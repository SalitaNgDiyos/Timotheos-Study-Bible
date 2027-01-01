/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* Phone screens: the pieces the three screens (Quiet Reader, Clear Tabs, Study Desk) are built from.
 * Everything here works on the app's own data and functions (api.*, state, TimotheosStudy, TimotheosModules …):
 * sheets, full-screen pages, the Go-to browser, verse actions, commentary / dictionary / cross-reference / compare
 * cards, Library, Search, Study, Read aloud settings, the reading-view settings and the help list. */
/* global api, state, views, storeViews, ensurePanes, refName, go, step, selectVerse, setShow, zoomView, sanitize, versePreview, noteHtml, followLink, setActive,
   toggleLink, setVerseNumbers, passLabel, newPlanDialog, TimotheosIcons, TimotheosStudy, TimotheosModules, TimotheosTools, TimotheosSpeech,
   TimotheosOptions, TimotheosBookSearch, TimotheosPhone, runCommand */
(function () {
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const root = document.documentElement;
  const ic = (n, s = 22) => (window.TimotheosIcons ? TimotheosIcons.icon(n, s) : '');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const flash = m => { try { TimotheosStudy.flash(m); } catch (e) { /* none */ } };
  const ud = () => (TimotheosStudy.study && TimotheosStudy.study.ud) || {};
  const bookOf = b => { const n = +b; return (state.nav || []).find(x => +x.id === n) || null; };
  const vkey = (b, c, v) => `${b}.${c}.${v}`;
  const parseKey = k => { const [b, c, v] = String(k).split('.').map(x => parseInt(x, 10)); return { b, c, v }; };
  const rn = r => { try { return refName(r); } catch (e) { return ''; } };
  const activeBible = () => ((views()[state.active] || {}).bible) || (state.settings.openBibles || [])[0] || '';
  const bibleInfo = id => state.infos.get(id || activeBible()) || {};
  const bibleAbbr = id => bibleInfo(id).abbr || '';
  const chapterTitle = (b, c) => { const k = bookOf(b); return k ? `${k.name} ${c}` : ''; };
  const GRP = { OT: 'Old Testament', NT: 'New Testament', AP: 'Apocrypha', APX: 'Other books' };
  const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
  const text = html => { const d = document.createElement('div'); d.innerHTML = html; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

  /* ================================================================ the phone's Back button / gesture
   * Each sheet, page, drawer or dialog that opens adds a step to the web view's history, so Back closes it (instead of leaving the app).
   * When the screen closes it itself, that step is taken out again. */
  // one history step stands for all of them: Back closes the top one, and the step is put back while more are open
  const backs = []; let armed = false, pending = false;
  const arm = () => { if (armed || pending || (!backs.length && !navBack.length)) return; try { history.pushState({ pui: 1 }, ''); armed = true; } catch (e) { /* */ } };
  function pushBack(close, tag) { if (!root.classList.contains('sk')) return; backs.push({ close, tag }); arm(); }
  function dropBack(tag) { const i = backs.map(b => b.tag).lastIndexOf(tag); if (i < 0) return; backs.splice(i, 1);
    if (!backs.length && !navBack.length && armed && !pending) { pending = true; try { history.back(); } catch (e) { pending = false; } } }
  window.addEventListener('popstate', () => {
    if (pending) { pending = false; armed = false; arm(); return; }
    armed = false; const b = backs.pop(); if (b) { try { b.close(true); } catch (e) { /* */ } } else navGo(-1); arm();
  });
  const fromBack = tag => { const b = backs.find(x => x.tag === tag); return !b; };

  /* ================================================================ back and forward through the app (0.6.141)
   * The last ten steps: each screen that opened (Library, Search, a module, Parallel Bibles…) and each jump to another chapter.
   * ← (and the phone's Back button) undoes the last step: it closes that screen, or goes back to the chapter before; → does it
   * again. A small pill at the bottom left holds ← and →; it fades while the text scrolls. */
  const NAV_MAX = 10; const navBack = [], navFwd = []; let navMoving = false;
  const isSk = () => root.classList.contains('sk');
  const sameSnap = (a, b) => a && b && a.t === 'state' && b.t === 'state' && a.bible === b.bible && a.ref && b.ref && a.ref.b === b.ref.b && a.ref.c === b.ref.c && (a.ref.v || 1) === (b.ref.v || 1);
  const curSnap = (idx) => { const i = (idx != null && views()[idx]) ? idx : state.active; return { t: 'state', i, bible: (views()[i] || {}).bible || activeBible(), ref: { b: state.ref.b, c: state.ref.c, v: state.ref.v || 1 } }; };
  function bibleHasRef(bid, r) {
    if (!bid || !r) return true;
    const inf = state.infos && state.infos.get(bid);
    if (!inf) return true;
    return r.c === 0
      ? !!(inf.chapter0 && inf.chapter0[r.b] > 0)
      : !!(inf.books && inf.books[r.b] && inf.books[r.b][r.c - 1] > 0);
  }
  function navPush(e) {
    if (navMoving || !isSk()) return;
    if (e && e.t === 'state' && !bibleHasRef(e.bible, e.ref)) return;   // do not push a "not in this Bible" dead screen onto Back
    const last = navBack[navBack.length - 1];
    if (sameSnap(last, e)) return;
    if (e && (e.t === 'state' || e.t === 'ref' || e.t === 'bible')) hideBookReturn();
    navBack.push(e); while (navBack.length > NAV_MAX) navBack.shift(); navFwd.length = 0; navDraw(); arm();
  }
  let bookReturnEl = null;
  function hideBookReturn() { if (bookReturnEl) bookReturnEl.classList.add('hidden'); }
  function showBookReturn(snap) {
    if (!isSk() || !snap || !snap.id) return;
    if (!bookReturnEl) {
      bookReturnEl = document.createElement('div');
      bookReturnEl.id = 'pBookReturn';
      bookReturnEl.className = 'hidden';
      bookReturnEl.innerHTML = `<button type="button" class="pbr-go" aria-label="Return to book">${ic('back', 16)}<span></span></button><button type="button" class="pbr-x" aria-label="Dismiss">${ic('close', 14)}</button>`;
      bookReturnEl.querySelector('.pbr-x').onclick = e => { e.stopPropagation(); hideBookReturn(); };
      document.body.appendChild(bookReturnEl);
    }
    const label = snap.title || 'Book';
    bookReturnEl.querySelector('.pbr-go span').textContent = label;
    bookReturnEl.querySelector('.pbr-go').onclick = () => {
      hideBookReturn();
      openModule(snap.id, snap.tid, snap.scrollTop || 0);
    };
    bookReturnEl.classList.remove('hidden');
  }
  function captureBookReturn() {
    if (!isSk() || !stack.length) return null;
    const top = stack[stack.length - 1];
    if (!top || !top.el || !top.el.classList.contains('modpage')) return null;
    if (top.o && typeof top.o.captureBook === 'function') {
      const s = top.o.captureBook();
      if (s && s.id) return s;
    }
    return lastBook && lastBook.id ? { ...lastBook } : null;
  }
  function pushBookReturn(snap) {
    if (!isSk() || !snap || !snap.id) return;
    const entry = { t: 'book', id: snap.id, tid: snap.tid, title: snap.title, scrollTop: snap.scrollTop || 0, reopen: () => openModule(snap.id, snap.tid, snap.scrollTop || 0) };
    navBack.push(entry); while (navBack.length > NAV_MAX) navBack.shift(); navFwd.length = 0; navDraw(); arm();
    showBookReturn(snap);
  }
  function navGo(d) {
    const from = d < 0 ? navBack : navFwd, to = d < 0 ? navFwd : navBack;
    if (!from.length) return navDraw();
    navMoving = true;
    try {
      while (from.length) {
        const e = from.pop();
        if (e.t === 'search' || e.t === 'book') {
          hideBookReturn();
          to.push(curSnap());
          if (e.reopen) e.reopen();
          break;
        } else if (e.t === 'page') {
          if (d < 0) {
            const k = stack.findIndex(p => p.el === e.el);
            if (k < 0) continue;   // already closed: skip straight to the next real step in one tap
            while (stack.length > k) popPage();
            to.push(e);
            break;
          } else {
            if (!e.reopen) continue;
            const p = e.reopen(); const el = p && p.el ? p.el : (stack[stack.length - 1] || {}).el;
            to.push({ ...e, el });
            break;
          }
        } else if (e.t === 'state' || e.t === 'ref' || e.t === 'bible') {
          const idx = (e.i != null && views()[e.i]) ? e.i : state.active;
          const cur = curSnap(idx);
          const wantBible = e.bible || cur.bible;
          const wantRef = e.ref || cur.ref;
          const bibleDiff = !!(wantBible && cur.bible && wantBible !== cur.bible && typeof switchPaneBible === 'function');
          const refDiff = !!(wantRef && (wantRef.b !== cur.ref.b || wantRef.c !== cur.ref.c || (wantRef.v || 1) !== cur.ref.v));
          const onSearchPg = !!(stack.length && stack[stack.length - 1].o && stack[stack.length - 1].o.isSearch);
          if (!onSearchPg && !bibleDiff && !refDiff) continue;   // no-op entry: skip so one tap always moves
          if (onSearchPg) {
            const sEntry = stack[stack.length - 1].o.searchBackEntry;
            clearPages();
            if (sEntry) to.push(sEntry);
          } else if (bibleHasRef(cur.bible, cur.ref) || !sameSnap(to[to.length - 1], cur)) {
            to.push(cur);
          }
          if (bibleDiff) {
            Promise.resolve(switchPaneBible(idx, wantBible, true, wantRef)).then(() => {
              if (window.TimotheosSkins && TimotheosSkins.refresh) TimotheosSkins.refresh();
              navDraw();
            });
          } else if (refDiff) {
            Promise.resolve(go({ ...wantRef, history: false, keepFwd: true })).then(() => {
              if (window.TimotheosSkins && TimotheosSkins.refresh) TimotheosSkins.refresh();
              navDraw();
            });
          } else {
            navDraw();
          }
          break;
        }
      }
    } finally { navMoving = false; }
    while (to.length > NAV_MAX) to.shift();
    navDraw();
  }
  /** a page closed by hand (its own ← or a swipe) is a step back too: it can be opened again with → */
  function navPageClosed(el) {
    if (navMoving) return; const k = navBack.map(x => x.el).lastIndexOf(el); if (k < 0) return;
    const [e] = navBack.splice(k, 1); if (e.reopen) { navFwd.push(e); while (navFwd.length > NAV_MAX) navFwd.shift(); }
    navDraw();
  }
  new MutationObserver(() => { navDraw(); placePill(); }).observe(root, { attributes: true, attributeFilter: ['class'] });   // the skin, and the Bible view's see-through bar (tw-edge)
  // while a window (a note, a dialog) is open or the keyboard is up, the pill steps aside so that it covers nothing
  const pillAside = () => {
    if (!navPill) return;
    const m = document.getElementById('modal');
    const ae = document.activeElement;
    const typing = !!(ae && (ae.tagName === 'TEXTAREA' || ae.isContentEditable || (ae.tagName === 'INPUT' && !/^(checkbox|radio|range|color|button|submit|reset|file)$/i.test(ae.type || ''))));
    navPill.classList.toggle('aside', !!(m && !m.classList.contains('hidden')) || typing);
  };
  document.addEventListener('focusin', pillAside); document.addEventListener('focusout', () => setTimeout(pillAside, 50));
  { const m = document.getElementById('modal'); if (m) new MutationObserver(pillAside).observe(m, { attributes: true, attributeFilter: ['class'] }); }   // the pill shows with the phone skin
  window.addEventListener('timotheos-jump', ev => { const f = ev.detail && ev.detail.from; if (f) navPush({ t: 'state', i: state.active, bible: activeBible(), ref: { b: f.b, c: f.c, v: f.v || 1 } }); });
  window.addEventListener('timotheos-bible-switch', ev => { const d = ev.detail; if (d && d.from && d.from !== d.to) navPush({ t: 'state', i: d.i, bible: d.from, ref: d.ref ? { b: d.ref.b, c: d.ref.c, v: d.ref.v || 1 } : { b: state.ref.b, c: state.ref.c, v: state.ref.v || 1 } }); });
  let navPill = null, navFade = 0;
  /* hold the pill for a moment, then drag it anywhere on the screen; the place is remembered (as a share of the screen, so it
     stays put when the phone turns) */
  /** the height of the phone's own navigation bar when the page reaches under it (the Bible view draws under a see-through bar) */
  const navBarH = () => {
    const cs = getComputedStyle(root);
    const nh = root.classList.contains('tw-edge') ? (parseFloat(cs.getPropertyValue('--nav-h')) || 0) : 0;
    const sb = parseFloat(cs.getPropertyValue('--safe-b')) || 0;
    return Math.max(nh, sb);
  };
  const navTopInset = () => parseFloat(getComputedStyle(root).getPropertyValue('--safe-t')) || 0;
  const npScale = () => parseFloat(getComputedStyle(root).getPropertyValue('--np-scale')) || 1;
  const pillMaxTop = h => innerHeight - navBarH() - h - 8;   // the pill always stays above that bar
  function placePill() {
    if (!navPill) return;
    if (window.TimotheosSkins && TimotheosSkins.WM && TimotheosSkins.WM.cfg) {
      const st = TimotheosSkins.WM.cfg().navPillStyle || 'classic';
      navPill.dataset.pillStyle = st;
      if (window.TimotheosNavPills && TimotheosNavPills.applyArt) TimotheosNavPills.applyArt(navPill, st);
    }
    const p = state.settings.navPillPos;
    if (!p || !isFinite(p.x) || !isFinite(p.y)) { navPill.style.left = navPill.style.top = ''; navPill.classList.remove('placed'); return; }
    const sc = npScale(), w = (navPill.offsetWidth || 154) * sc, h = (navPill.offsetHeight || 50) * sc;
    const minY = navTopInset() + 6;
    navPill.classList.add('placed');
    navPill.style.left = Math.max(6, Math.min(innerWidth - w - 6, p.x * innerWidth)) + 'px';
    navPill.style.top = Math.max(minY, Math.min(pillMaxTop(h), p.y * innerHeight)) + 'px';
  }
  function pillDrag(el) {
    // touch first (the phone's own events: pointer events can be cancelled by the web view during a long press), the mouse as well
    let hold = 0, on = false, dx = 0, dy = 0, x0 = 0, y0 = 0;
    const lift = () => { on = true; const r = el.getBoundingClientRect(); dx = x0 - r.left; dy = y0 - r.top; el.classList.add('placed', 'dragging'); el.style.left = r.left + 'px'; el.style.top = r.top + 'px'; try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* */ } };
    const start = (x, y) => { x0 = x; y0 = y; clearTimeout(hold); hold = setTimeout(lift, 350); };
    const move = (x, y) => {
      if (!on) { if (Math.hypot(x - x0, y - y0) > 12) clearTimeout(hold); return false; }
      const sc = npScale(), w = (el.offsetWidth || 154) * sc, h = (el.offsetHeight || 50) * sc;
      el.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - dx)) + 'px';
      el.style.top = Math.max(navTopInset() + 6, Math.min(pillMaxTop(h), y - dy)) + 'px';
      return true;
    };
    const end = () => {
      clearTimeout(hold); if (!on) return; on = false; el.classList.remove('dragging'); el._dragged = true; setTimeout(() => { el._dragged = false; }, 400);
      const r = el.getBoundingClientRect(); save({ navPillPos: { x: r.left / innerWidth, y: r.top / innerHeight } });
    };
    let movedTap = false;
    el.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; movedTap = false; start(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    el.addEventListener('touchmove', e => { const t = e.touches[0]; if (t && Math.hypot(t.clientX - x0, t.clientY - y0) > 12) movedTap = true; if (t && move(t.clientX, t.clientY)) e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', e => {
      if (on) { e.preventDefault(); end(); return; }
      clearTimeout(hold);
      if (!movedTap && !el._dragged) {
        const b = e.target && e.target.closest && e.target.closest('[data-nav]');
        if (b && !b.disabled) { e.preventDefault(); navPill.classList.remove('fade'); if (b.dataset.nav === 'menu') navPillMenu(); else navGo(+b.dataset.nav); return; }
      }
      end();
    }, { passive: false });
    el.addEventListener('touchcancel', end);
    el.addEventListener('mousedown', e => { if (e.button !== 0) return; start(e.clientX, e.clientY);
      const mm = ev => move(ev.clientX, ev.clientY), mu = () => { document.removeEventListener('mousemove', mm); document.removeEventListener('mouseup', mu); end(); };
      document.addEventListener('mousemove', mm); document.addEventListener('mouseup', mu); });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  let lastBook = (() => { try { const j = sessionStorage.getItem('tw.lastBook'); return j ? JSON.parse(j) : null; } catch (e) { return null; } })();
  function saveLastBook(b) {
    if (!b || !b.id) return;
    lastBook = Object.assign({}, lastBook && lastBook.id === b.id ? lastBook : {}, b);
    try { sessionStorage.setItem('tw.lastBook', JSON.stringify(lastBook)); } catch (e) { /* */ }
  }
  function openLastBook() {
    if (!lastBook || !lastBook.id) return false;
    openModule(lastBook.id, lastBook.tid, lastBook.scrollTop || 0);
    return true;
  }
  /** Read aloud from the menus: the text of the page on top (a Book module topic, Commentary, a dictionary entry…); the Bible when no page with text is open */
  function readHere() {
    const S = window.TimotheosSpeech; if (!S) return;
    if (S.isSpeaking()) { S.stop(); return; }
    const top = stack.length ? stack[stack.length - 1] : null;
    const el = top && top.el && top.el.isConnected ? top.el : null;
    if (el) {
      const lb = el.querySelector('#libBody');
      if (lb) {
        const ent = el.querySelector('.mentry');
        if (ent && ent.classList.contains('hidden')) { if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash('Open a topic, then Read aloud reads it'); return; }
        if (lb.textContent.trim()) return S.bookMenu ? S.bookMenu(null) : S.speakTopic(null, lb);
      }
      const box = [...el.querySelectorAll('.entry')].find(x => x.offsetParent !== null && x.textContent.trim());
      if (box) return S.speakTopic(null, box.parentElement || box);
    }
    S.speakView(state.active, null);
  }
  function navPillMenu() {
    const speaking = !!(window.TimotheosSpeech && TimotheosSpeech.isSpeaking());
    const bmOn = !!(window.TimotheosSkins && TimotheosSkins.WM && TimotheosSkins.WM.cfg().bibleMode);
    const s = sheet(`<div class="rows">
      <button type="button" class="prr" data-pm="read">${ic('speaker', 20)}<span>${speaking ? 'Stop reading aloud' : 'Read aloud'}</span></button>
      <button type="button" class="prr" data-pm="biblemode">${ic('book', 20)}<span>Quiet Time Mode: ${bmOn ? 'On' : 'Off'}</span><small>${bmOn ? 'Notifications silenced — tap to turn off' : 'Silence interruptions during quiet time'}</small></button>
      <button type="button" class="prr" data-pm="view">${ic('text', 20)}<span>Reading view</span><small>text size, paragraphs, Strong’s, colours</small></button>
      <button type="button" class="prr" data-pm="tv">${ic('eye', 20)}<span>Present to TV</span><small>show active verse on Smart TV</small></button>
      <button type="button" class="prr" data-pm="bible">${ic('book', 20)}<span>Choose Bible</span><small>${esc(bibleAbbr())}</small></button>
      <button type="button" class="prr" data-pm="library">${ic('library', 20)}<span>Library</span></button>
      ${lastBook && lastBook.id ? `<button type="button" class="prr" data-pm="lastbook">${ic('book', 20)}<span>${esc(lastBook.title || 'Last book')}</span><small>Return to book</small></button>` : ''}
      <button type="button" class="prr" data-pm="go">${ic('search', 20)}<span>Go to verse…</span></button>
      <button type="button" class="prr" data-pm="search">${ic('search', 20)}<span>Search</span></button>
      <button type="button" class="prr" data-pm="opts">${ic('gear', 20)}<span>Options</span></button>
    </div>`, { title: 'Navigation options' });
    s.onclick = e => {
      const b = e.target.closest('[data-pm]'); if (!b) return;
      const a = b.dataset.pm; closeSheet();
      if (a === 'read') readHere();
      else if (a === 'biblemode') { if (window.TimotheosSkins && TimotheosSkins.toggleBibleMode) TimotheosSkins.toggleBibleMode(); }
      else if (a === 'view') setTimeout(() => readingSheet(), 60);
      else if (a === 'tv') setTimeout(() => { if (window.TimotheosTv) TimotheosTv.openModal(); }, 60);
      else if (a === 'bible') setTimeout(() => chooseBible(), 60);
      else if (a === 'library') setTimeout(() => library(), 60);
      else if (a === 'lastbook') setTimeout(() => openLastBook(), 60);
      else if (a === 'go') setTimeout(() => goSheetGrid(), 60);
      else if (a === 'search') setTimeout(() => search(), 60);
      else if (a === 'opts') runCommand('options');
    };
  }
  function navDraw() {
    if (!isSk()) { if (navPill) navPill.classList.add('hidden'); return; }
    if (!navPill) {
      navPill = document.createElement('div'); navPill.id = 'pNavPill'; navPill.setAttribute('role', 'group'); navPill.setAttribute('aria-label', 'Back and forward');
      const dotsV = '<svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="18.5" r="1.9"/></svg>';
      navPill.innerHTML = `<button type="button" data-nav="-1" aria-label="Back">${ic('back', 22)}</button><button type="button" data-nav="menu" aria-label="Options">${dotsV}</button><button type="button" data-nav="1" aria-label="Forward">${ic('forward', 22)}</button>`;
      navPill.addEventListener('click', e => { if (navPill._dragged) { navPill._dragged = false; e.stopPropagation(); return; } const b = e.target.closest('[data-nav]'); if (b && !b.disabled) { if (b.dataset.nav === 'menu') navPillMenu(); else navGo(+b.dataset.nav); } });
      document.body.appendChild(navPill);
      pillDrag(navPill); placePill(); window.addEventListener('resize', placePill);
      document.addEventListener('scroll', () => { if (!navPill.classList.contains('fade')) navPill.classList.add('fade'); clearTimeout(navFade); navFade = setTimeout(() => navPill.classList.remove('fade'), 700); }, { capture: true, passive: true });
    }
    navPill.classList.remove('hidden');
    navPill.querySelector('[data-nav="-1"]').disabled = !navBack.length;
    navPill.querySelector('[data-nav="1"]').disabled = !navFwd.length;
  }

  /* ================================================================ drag a popup back to the edge it came from
   * swipeAway(el, dir, close): dir is the way it goes out ('down' for a sheet from the bottom, 'up' for one dropped from the top bar,
   * 'right' / 'left' for a page or drawer from that side). The popup follows the finger; let go far enough (or flick) and it closes,
   * otherwise it springs back. A list inside that can still scroll that way scrolls first; sliders and text boxes are left alone. */
  const SKIP = 'input[type="range"], textarea, select, input:not([type]), input[type="text"], input[type="search"], input[type="number"], [contenteditable="true"], .nodrag';
  function canScroll(from, stop, dir) {
    for (let n = from; n && n !== stop.parentNode; n = n.parentElement) {
      if (n.nodeType !== 1) continue; const cs = getComputedStyle(n);
      if (dir === 'down' || dir === 'up') { if (!/(auto|scroll)/.test(cs.overflowY) || n.scrollHeight <= n.clientHeight + 1) continue; if (dir === 'down' ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true; }
      else { if (!/(auto|scroll)/.test(cs.overflowX) || n.scrollWidth <= n.clientWidth + 1) continue; if (dir === 'right' ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1) return true; }
      if (n === stop) break;
    }
    return false;
  }
  function swipeAway(el, dir, close, o = {}) {
    if (!el || el._swipe) return; el._swipe = 1;
    const vert = dir === 'down' || dir === 'up', sign = dir === 'down' || dir === 'right' ? 1 : -1;
    let x0 = 0, y0 = 0, t0 = 0, live = false, dead = false, d = 0;
    const set = (v, anim) => { el.style.transition = anim ? 'transform .2s ease, opacity .2s ease' : 'none'; el.style.transform = v == null ? '' : (o.base ? o.base + ' ' : '') + (vert ? `translateY(${v}px)` : `translateX(${v}px)`); };
    el.addEventListener('touchstart', e => {
      live = false; dead = e.touches.length !== 1 || !!(e.target.closest && e.target.closest(SKIP)) || (o.handle && !e.target.closest(o.handle));
      if (o.edge && !dead) { const t = e.touches[0]; const r = el.getBoundingClientRect(); const near = dir === 'right' ? t.clientX - r.left : dir === 'left' ? r.right - t.clientX : dir === 'down' ? t.clientY - r.top : r.bottom - t.clientY; if (near > o.edge) dead = true; }
      if (dead) return; const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = performance.now(); d = 0;
    }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (dead) return; const t = e.touches[0]; const dx = t.clientX - x0, dy = t.clientY - y0;
      if (!live) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        const along = (vert ? dy : dx) * sign, across = Math.abs(vert ? dx : dy);
        if (along <= 0 || across > along || canScroll(e.target, el, dir)) { dead = true; return; }
        live = true; x0 = t.clientX; y0 = t.clientY; el.classList.add('pswiping');
      }
      d = Math.max(0, ((vert ? t.clientY - y0 : t.clientX - x0)) * sign); set(d * sign, false); if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = () => {
      if (!live) return; live = false; el.classList.remove('pswiping');
      const r = el.getBoundingClientRect(), size = vert ? r.height : r.width, v = d / Math.max(1, performance.now() - t0);
      if (d > Math.min(110, size * 0.3) || (v > 0.55 && d > 30)) { set((size + 60) * sign, true); el.style.opacity = '0'; setTimeout(() => { close(); if (o.reset !== false) { el.style.transition = 'none'; el.style.transform = ''; el.style.opacity = ''; requestAnimationFrame(() => { el.style.transition = ''; }); } }, 190); }
      else { set(null, true); setTimeout(() => { el.style.transition = ''; }, 220); }
    };
    el.addEventListener('touchend', end, { passive: true }); el.addEventListener('touchcancel', end, { passive: true });
  }

  /* ================================================================ sheets */
  let sheetClose = null;
  function closeSheet(viaBack) {
    const w = $('#pSheet'); if (!w) return; const f = sheetClose; sheetClose = null; if (viaBack !== true) dropBack('sheet');
    w.classList.remove('in'); w.id = ''; setTimeout(() => w.remove(), 180); if (f) f();
  }
  /** a sheet from the bottom of the screen; returns its inner element */
  function sheet(html, o = {}) {
    const old = $('#pSheet'); if (old) { old.id = ''; old.remove(); if (sheetClose) { const f = sheetClose; sheetClose = null; f(); } } else pushBack(closeSheet, 'sheet');
    const w = document.createElement('div'); w.id = 'pSheet'; w.className = 'psheetwrap ' + (o.cls || '');
    w.innerHTML = `<div class="pscrim"></div><div class="psheet"${o.height ? ` style="max-height:${o.height}"` : ''}><div class="pgrab"></div>${o.title ? `<h4 class="ph4">${o.title}<button type="button" class="pclose" aria-label="Close">${ic('close', 18)}</button></h4>` : ''}<div class="psbody">${html}</div></div>`;
    document.body.appendChild(w); sheetClose = o.onClose || null;
    w.querySelector('.pscrim').onclick = closeSheet; const x = w.querySelector('.pclose'); if (x) x.onclick = closeSheet;
    // drag it down to close (from the grab bar, the title, or anywhere once its list is at the top)
    swipeAway(w.querySelector('.psheet'), 'down', () => { if (w.id === 'pSheet') closeSheet(); }, { reset: false });
    requestAnimationFrame(() => w.classList.add('in'));
    return w.querySelector('.psbody');
  }

  /* ================================================================ pages (full screen, stacked) */
  const stack = [];
  function host() { let h = $('#pHost'); if (!h) { h = document.createElement('div'); h.id = 'pHost'; document.body.appendChild(h); } return h; }
  /** a full-screen page: { title, back (default true), big (a large title in the body), actions (header buttons html), cls, onClose } */
  function pushPage(o = {}) {
    const el = document.createElement('section'); el.className = 'ppage ' + (o.cls || '');
    el.innerHTML = `<header class="pgbar">${o.back === false ? '' : `<button type="button" class="pib pgback" aria-label="Back">${ic('chevL', 24)}</button>`}<span class="pgtitle">${o.big ? '' : esc(o.title || '')}</span><span class="grow"></span>${o.actions || ''}</header><div class="pgbody">${o.big ? `<h2 class="pgbig">${esc(o.title || '')}</h2>` : ''}</div>`;
    host().appendChild(el); stack.push({ el, o }); root.classList.add('pg-open'); pushBack(() => popPage(true), 'page');
    if (o.back !== false) navPush({ t: 'page', el, reopen: o.reopen || null });
    const b = el.querySelector('.pgback'); if (b) b.onclick = () => popPage();
    // a page came in from the right: drag it back to the right to close it (screen tabs, which are not stacked pages, stay)
    if (o.back !== false) swipeAway(el, 'right', () => { if (stack.length && stack[stack.length - 1].el === el) popPage(); }, { reset: false });
    requestAnimationFrame(() => el.classList.add('in'));
    return { el, body: el.querySelector('.pgbody'), bar: el.querySelector('.pgbar') };
  }
  function popPage(viaBack) {
    const p = stack.pop(); if (!p) return; if (viaBack !== true) dropBack('page'); navPageClosed(p.el); p.el.classList.remove('in'); p.el.classList.add('out'); setTimeout(() => p.el.remove(), 200);
    if (p.o.onClose) try { p.o.onClose(); } catch (e) { /* */ }
    // the last page closed: the Bible text is shown again, not the old panel a page may have opened behind it
    if (!stack.length) { root.classList.remove('pg-open'); if (root.classList.contains('sk') && window.TimotheosPhone && TimotheosPhone.reading) TimotheosPhone.reading(); }
    window.dispatchEvent(new Event('pui-page'));
  }
  function clearPages() { while (stack.length) popPage(); }
  const pageCount = () => stack.length;

  /* borrow an element of the old panels (with all its handlers) into a page, and put it back afterwards */
  const borrowed = new WeakMap();
  function borrow(el, into) {
    if (!el || !into) return () => {};
    let rec = borrowed.get(el);
    if (!rec) {
      const mark = document.createComment('borrowed');
      if (el.parentNode) el.parentNode.insertBefore(mark, el);
      rec = { mark, wasHidden: el.classList.contains('hidden'), owner: into };
      borrowed.set(el, rec);
    } else {
      rec.owner = into;
    }
    el.dataset.puiBorrowed = '1';
    el.classList.remove('hidden');
    into.appendChild(el);
    return () => {
      const cur = borrowed.get(el);
      if (!cur || cur.owner !== into) return;
      borrowed.delete(el);
      delete el.dataset.puiBorrowed;
      if (cur.mark && cur.mark.parentNode && cur.mark.isConnected) {
        cur.mark.parentNode.insertBefore(el, cur.mark);
        cur.mark.remove();
      } else {
        const dh = $('#dholder');
        if (dh) dh.appendChild(el);
      }
      if (cur.wasHidden) el.classList.add('hidden');
    };
  }

  /* ================================================================ reading surface */
  function decorate(sec) {
    const tx = sec.querySelector('.bvtext'); if (!tx || !root.classList.contains('sk')) return;
    const [b, c] = String(sec.dataset.ref || `${state.ref.b}.${state.ref.c}`).split('.').map(Number);
    const i = +sec.dataset.i || 0; const id = (views()[i] || {}).bible;
    const k0 = bookOf(b); if (!k0) return;
    const k = (typeof navName === 'function' && navName(k0, id)) || k0;   // this pane's own Bible decides the book name
    const kick = `${(typeof isTlBible === 'function' && isTlBible(id) && TL_GRP[k0.grp]) || GRP[k0.grp] || ''}${bibleAbbr(id) ? ' · ' + bibleAbbr(id) : ''}`;
    let t = tx.querySelector(':scope > .sk-ttl');
    const html = `<small data-ab="${esc(bibleAbbr(id) || '')}">${esc(kick)}</small><span>${esc(k.name)} ${c}</span><button type="button" class="sk-aa" aria-label="Text format for this Bible">${ic('text', 18)}</button>`;
    if (!t) { t = document.createElement('div'); t.className = 'sk-ttl'; tx.insertBefore(t, tx.firstChild); }
    if (t.dataset.skk !== html) { t.dataset.skk = html; t.innerHTML = html; }   // compared by key: the icon's markup reads back differently
  }
  function decorateAll() { $$('#workbench .bv').forEach(decorate); }
  const obs = new MutationObserver(ms => { if (!root.classList.contains('sk')) return; const secs = new Set(); for (const m of ms) { const s = m.target.closest && m.target.closest('.bv'); if (s) secs.add(s); } secs.forEach(decorate); });
  window.addEventListener('load', () => { if (!root.classList.contains('mobile') && !root.classList.contains('sk')) return; const w = $('#workbench'); if (w) obs.observe(w, { childList: true, subtree: true }); });

  /** the verse under an element: { v, row, cell, ref, col, sec } */
  function verseOf(el) {
    const row = el && el.closest && el.closest('.bv tr[data-v], .bv .pv[data-v]'); if (!row) return null;
    const sec = row.closest('.bv'); const [b, c] = String(sec.dataset.ref || `${state.ref.b}.${state.ref.c}`).split('.').map(Number);
    const cell = row.querySelector('[data-col]') || (row.matches('[data-col]') ? row : null);
    const v = +row.dataset.v; return { v, row, cell, col: cell ? +cell.dataset.col : 0, ref: { b, c, v }, sec, i: +sec.dataset.i || 0 };
  }
  /** a tap between the lines of a paragraph (on the paragraph itself, not a verse): the verse nearest to that point */
  function verseAt(x, y, el) {
    if (!el || !el.closest || !el.closest('.bv .bvtext .pcol, .bv .bvtext .paraview')) return null;
    const cr = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    const n = cr && cr.startContainer; const hit = n && (n.nodeType === 1 ? n : n.parentElement); const r = hit && verseOf(hit); if (r) return r;
    let best = null, bd = Infinity;
    for (const pv of el.closest('.bvtext').querySelectorAll('.pv[data-v]')) for (const q of pv.getClientRects()) {
      const dx = x < q.left ? q.left - x : x > q.right ? x - q.right : 0, dy = y < q.top ? q.top - y : y > q.bottom ? y - q.bottom : 0, d = dx * dx + dy * dy * 4;
      if (d < bd) { bd = d; best = pv; }
    }
    return best ? verseOf(best) : null;
  }
  function markVerse(row, on) { $$('.pvmark').forEach(x => x.classList.remove('pvmark')); if (row && on) row.classList.add('pvmark'); }

  /* ================================================================ verse actions (the same functions for every screen) */
  const HL = [['yellow', '#d8b46f'], ['green', '#7fa38a'], ['blue', '#7b9cc9'], ['pink', '#c9877b'], ['purple', '#a68ac9'], ['orange', '#e0a07a'], ['teal', '#6fc1b5'], ['red', '#c46a6a'], ['gray', '#9a9a9a']];
  const act = {
    copy: x => TimotheosStudy.quickCopy({ ...x.ref }),
    highlight: (x, color) => { const t = TimotheosStudy.selectionTarget(x.cell); if (t) TimotheosStudy.highlight(t, color || lastColor()); },
    unhighlight: x => { const t = TimotheosStudy.selectionTarget(x.cell); if (t) TimotheosStudy.highlight(t, null); },
    underline: x => { const t = TimotheosStudy.selectionTarget(x.cell); if (t) TimotheosStudy.highlight(t, 'ul'); },
    read: async x => { if (TimotheosSpeech.isSpeaking()) TimotheosSpeech.stop(); setActive(x.i); selectVerse(x.v, false); await new Promise(r => setTimeout(r, 30)); TimotheosSpeech.speakView(x.i, null); },
    compare: x => compareSheet(x.ref),
    xref: x => xrefSheet(x.ref),
    commentary: x => commentarySheet(x.ref),
    note: x => TimotheosStudy.editNote(vkey(x.ref.b, x.ref.c, x.v)),
    wnote: (x, w) => { if (w && w.pt) TimotheosStudy.noteOnWordAt(w.pt.x, w.pt.y); },
    bookmark: x => bookmarkSheet(x.ref),
    list: x => TimotheosStudy.addToList([{ ...x.ref }]),
    copydlg: x => TimotheosStudy.copyDialog({ v1: x.v, v2: x.v }),
    addxref: x => { selectVerse(x.v, false); TimotheosModules.addXref(x.v); },
    select: x => { root.classList.add('sk-selecting'); flash('Select the words, then hold the verse again'); },
    lookup: (x, w) => wordSheet(w || {}),
    copyword: () => { const t = copyWordNow; if (t) api.copyText(t, null).then(() => flash(`Copied “${shortW(t)}”`)); },
    correct: (x, w) => correctionSheet(x, w)
  };
  const lastColor = () => { try { return localStorage.getItem('tw.hl') || 'yellow'; } catch (e) { return 'yellow'; } };
  const setLastColor = c => { try { localStorage.setItem('tw.hl', c); } catch (e) { /* */ } };
  const ACTS = [['copy', 'copy', 'Copy'], ['highlight', 'highlight', 'Highlight'], ['underline', 'underline', 'Underline'], ['read', 'speaker', 'Read aloud'], ['compare', 'compare', 'Compare'], ['xref', 'xref', 'Cross-refs'], ['commentary', 'commentary', 'Commentary'], ['note', 'note', 'Note']];
  const MORE_ACTS = [['bookmark', 'bookmark', 'Bookmark'], ['list', 'study', 'Add to list'], ['copydlg', 'copy', 'Copy verses…'], ['addxref', 'plus', 'Add cross-ref'], ['select', 'select', 'Select words'], ['unhighlight', 'close', 'Remove marks']];
  /** the verse sheet of Quiet Reader (hold a verse) */
  let copyWordNow = '';
  const shortW = t => t.length > 28 ? t.slice(0, 27) + '…' : t;
  function collectWordTags(x, word, selT) {
    const strongs = new Set((word && word.strongs) || []);
    const morphs = new Set((word && word.morphs) || []);
    let lemma = (word && word.lemma) || '';
    try {
      const sel = window.getSelection && window.getSelection();
      if (selT && sel && sel.rangeCount && !sel.isCollapsed) {
        const rg = sel.getRangeAt(0);
        const hostEl = x.cell || x.row;
        if (hostEl) {
          hostEl.querySelectorAll('.word[data-strong], [data-strong], [data-morph]').forEach(el => {
            try {
              if (!rg.intersectsNode(el)) return;
              (el.dataset.strong || '').split(/\s+/).filter(Boolean).forEach(k => strongs.add(k));
              (el.dataset.morph || '').split(/\s+/).filter(Boolean).forEach(k => morphs.add(k));
              if (!lemma && el.dataset.lemma) lemma = el.dataset.lemma;
            } catch (e) { /* */ }
          });
        }
      }
    } catch (e) { /* */ }
    return { word: copyWordNow || (word && word.word) || '', strongs: [...strongs], morphs: [...morphs], lemma };
  }
  function verseSheet(x, word) {
    markVerse(x.row, true);
    const selT = String(window.getSelection ? window.getSelection() : '').replace(/\s+/g, ' ').trim();
    copyWordNow = (selT && selT.length <= 80 ? selT : '') || (word && word.word) || '';   // what is selected comes first, else the word that was held
    const corrWord = collectWordTags(x, word, selT);
    const hasNote = !!(ud().notes || {})[vkey(x.ref.b, x.ref.c, x.v)];
    const s = sheet(`<div class="acts">${ACTS.map(([a, i, l]) => `<button type="button" class="act" data-a="${a}"><i>${ic(i, 24)}</i>${a === 'note' && hasNote ? 'Edit note' : l}</button>`).join('')}</div>
      <div class="pdots"><span>Highlight colour</span>${HL.slice(0, 5).map(([c, h]) => `<button type="button" class="pdot${c === lastColor() ? ' on' : ''}" data-c="${c}" style="background:${h}" aria-label="${c}"></button>`).join('')}</div>
      <div class="pills">${MORE_ACTS.map(([a, i, l]) => `<button type="button" class="pill" data-a="${a}">${ic(i, 16)} ${l}</button>`).join('')}${word && word.word && word.pt ? `<button type="button" class="pill" data-a="wnote">${ic('note', 16)} Note on “${esc(word.word.length > 18 ? word.word.slice(0, 17) + '…' : word.word)}”</button>` : ''}${word && (word.word || (word.strongs || []).length) ? `<button type="button" class="pill" data-a="lookup">${ic('lexicon', 16)} Look up “${esc(word.word || word.strongs[0])}”</button><button type="button" class="pill" data-a="find">${ic('search', 16)} Find “${esc(word.word || word.strongs[0])}”</button>` : ''}${copyWordNow ? `<button type="button" class="pill" data-a="copyword">${ic('copy', 16)} Copy “${esc(shortW(copyWordNow))}”</button>` : ''}<button type="button" class="pill" data-a="correct">${ic('edit', 16)} ${copyWordNow ? `Correct “${esc(shortW(copyWordNow))}”` : 'Suggest correction…'}</button></div>`,
    { title: `${esc(rn(x.ref))} <em>${esc(bibleAbbr((views()[x.i] || {}).bible))}</em>`, cls: 'verse', onClose: () => markVerse(null) });
    s.addEventListener('click', e => {
      const d = e.target.closest('[data-c]'); if (d) { setLastColor(d.dataset.c); $$('.pdot', s).forEach(z => z.classList.toggle('on', z === d)); act.highlight(x, d.dataset.c); return; }
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      closeSheet(); if (state.ref.v !== x.v) selectVerse(x.v, false);
      if (a === 'find') return search({ q: word.word || word.strongs[0], only: (state.settings.openBibles || [])[0] });
      setTimeout(() => act[a](x, a === 'correct' ? corrWord : word), 60);
    });
  }

  /* ================================================================ word correction dialog -> email */
  const CORR_EMAIL = 'malayangbiblia@gmail.com';
  async function lookupCorrectionTags(w, bid) {
    const dicts = (state.modules.dicts || (state.modules.books || []).filter(b => b.kind === 'dictionary')).filter(d => !d.locked);
    const matchMods = re => dicts.filter(d => re.test(`${d.abbr || ''} ${d.title || ''} ${d.name || ''} ${d.id || ''}`));
    const tgbelMods = matchMods(/\btgbel\b|\bgbl\b|tgbel|gbl[-_\s]?epv|greek\s+bible\s+english\s+lexicon/i);
    const morphMods = matchMods(/\bpmad\b|\brmac\b|pmad|rmac|packard|robinson/i);

    const strongs = (w && w.strongs || []).filter(Boolean);
    const morphs = (w && w.morphs || []).filter(Boolean);
    const lemmaKey = (w && w.lemma || '').trim();

    const lemmaParts = []; let lemmaBadge = '';
    const lemmaKeys = strongs.length ? strongs : (lemmaKey ? [lemmaKey] : []);
    for (const k of lemmaKeys) {
      let hit = null, src = '';
      for (const m of tgbelMods) {
        const r = await api.bookLookup(m.id, k).catch(() => null);
        if (r && r.html) { hit = r; src = m.abbr || m.title || 'TGBEL'; break; }
      }
      if (!hit && /^[GH]\d+[a-z]?$/i.test(k)) {
        const r = await api.lookup('strong', k, bid).catch(() => null);
        if (r && r.html) { hit = r; src = r.dict || 'Strong\'s'; }
      }
      if (hit) {
        if (!lemmaBadge) lemmaBadge = src;
        const plain = text(dropLemmaLine(sanitize(hit.html), k));
        const head = lemmaOf(k, hit);
        lemmaParts.push(`${k}${head ? ' (' + head + ')' : ''}: ${plain.slice(0, 320)}${plain.length > 320 ? '…' : ''}`);
      } else {
        lemmaParts.push(`${k}: Not found in TGBEL (GBL)`);
      }
    }
    const lemmaText = lemmaParts.length ? lemmaParts.join('\n') : 'No Strong\'s / lemma tag on the selected word.';

    const morphParts = []; let morphBadge = '';
    for (const mc of morphs) {
      let hit = null, src = '';
      for (const m of morphMods) {
        const r = await api.bookLookup(m.id, mc).catch(() => null);
        if (r && r.html) { hit = r; src = m.abbr || m.title || 'PMAD/RMAC'; break; }
      }
      if (!hit) {
        const r = await api.lookup('morph', mc, bid).catch(() => null);
        if (r && r.html) { hit = r; src = r.dict || 'Morphology'; }
      }
      if (hit) {
        if (!morphBadge) morphBadge = src;
        const plain = text(sanitize(hit.html));
        morphParts.push(`${mc}: ${plain.slice(0, 240)}${plain.length > 240 ? '…' : ''}`);
      } else {
        morphParts.push(`${mc}: Not found in PMAD / RMAC`);
      }
    }
    const morphText = morphParts.length ? morphParts.join('\n') : 'No morphology tag on the selected word.';
    return { lemmaText, lemmaBadge, morphText, morphBadge };
  }
  function correctionSheet(x, w) {
    const bid = (views()[x.i] || {}).bible || activeBible();
    const bAbbr = bibleAbbr(bid);
    const verseLabel = rn(x.ref) || `${x.ref.b}:${x.ref.c}:${x.ref.v}`;
    const initTarget = (w && w.word) || copyWordNow || '';
    const tbmDevMode = !!(window.TimotheosOptions && TimotheosOptions.appearance && TimotheosOptions.appearance().wmTbmDevMode);
    let tagState = { lemmaText: 'Looking up TGBEL (GBL)…', lemmaBadge: '', morphText: 'Looking up PMAD / RMAC…', morphBadge: '' };

    const s = sheet(`<div class="pcorr">
      <div class="pcorr-tag"><div class="pcorr-th"><span>Lemma Definition · TGBEL (GBL)</span><em id="pcorrLemmaSrc"></em></div><div class="pcorr-tb" id="pcorrLemma">Looking up…</div></div>
      <div class="pcorr-tag"><div class="pcorr-th"><span>Morph Code · PMAD / RMAC</span><em id="pcorrMorphSrc"></em></div><div class="pcorr-tb" id="pcorrMorph">Looking up…</div></div>
      <label class="pcorr-lbl" for="pcorrTarget">Selected word(s) to revise</label>
      <input type="text" class="pcorr-in" id="pcorrTarget" value="${esc(initTarget)}" placeholder="Target word(s) in this verse" autocomplete="off">
      <label class="pcorr-lbl" for="pcorrNew">New word(s)</label>
      <input type="text" class="pcorr-in" id="pcorrNew" placeholder="Enter replacement word(s)" autocomplete="off">
      <label class="pcorr-lbl" for="pcorrReason">Reason for the change</label>
      <textarea class="pcorr-ta" id="pcorrReason" rows="3" placeholder="Explain why this revision is needed…"></textarea>
      <button type="button" class="pcorr-submit" id="pcorrSubmit">${ic('check', 18)} ${tbmDevMode ? 'Save Correction for TBM' : 'Submit &amp; Send Correction'}</button>
    </div>`, { title: `Word Correction · ${esc(verseLabel)} <em>${esc(bAbbr)}</em>`, cls: 'tall corr', onClose: () => markVerse(null) });

    lookupCorrectionTags(w || {}, bid).then(res => {
      tagState = res;
      const lb = s.querySelector('#pcorrLemma'), ls = s.querySelector('#pcorrLemmaSrc');
      const mb = s.querySelector('#pcorrMorph'), ms = s.querySelector('#pcorrMorphSrc');
      if (lb) lb.textContent = res.lemmaText;
      if (ls) ls.textContent = res.lemmaBadge;
      if (mb) mb.textContent = res.morphText;
      if (ms) ms.textContent = res.morphBadge;
    });

    const btn = s.querySelector('#pcorrSubmit');
    btn.onclick = async () => {
      const targetEl = s.querySelector('#pcorrTarget'), newEl = s.querySelector('#pcorrNew'), reasonEl = s.querySelector('#pcorrReason');
      const target = (targetEl.value || '').trim();
      const newWord = (newEl.value || '').trim();
      const reason = (reasonEl.value || '').trim();
      if (!target) { flash('Enter the selected word(s) to revise'); targetEl.focus(); return; }
      if (!newWord) { flash('Enter the new word(s)'); newEl.focus(); return; }

      btn.disabled = true;
      try {
        if (tbmDevMode && window.TwFiles && typeof window.TwFiles.saveTbmCorrection === 'function') {
          const now = new Date();
          const pad = n => String(n).padStart(2, '0');
          const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
          const id = `corr_${stamp}_${x.ref.b}_${x.ref.c}_${x.ref.v}`;
          const fileName = `tbm-correction_${stamp}_${x.ref.b}_${x.ref.c}_${x.ref.v}.json`;
          const payload = {
            schema: 1,
            id,
            createdAt: now.toISOString(),
            sourceApp: 'Timotheos',
            bibleId: bid || '',
            bibleAbbr: bAbbr || '',
            b: x.ref.b,
            c: x.ref.c,
            v: x.ref.v,
            ref: verseLabel,
            target,
            replacement: newWord,
            reason: reason || '',
            lemma: tagState.lemmaText || '',
            lemmaSource: tagState.lemmaBadge || '',
            morph: tagState.morphText || '',
            morphSource: tagState.morphBadge || ''
          };
          window.__twTbmSaved = status => {
            window.__twTbmSaved = null;
            if (status === 'ok') { closeSheet(); flash('Saved correction for TBM'); }
            else { btn.disabled = false; flash('Could not save correction for TBM'); }
          };
          window.TwFiles.saveTbmCorrection(fileName, JSON.stringify(payload, null, 2));
          return;
        }

        const subject = `[${verseLabel}: “${target}” word correction]`;
        const body = [
          `Verse: ${verseLabel}${bAbbr ? ' (' + bAbbr + ')' : ''}`,
          `Selected word(s): ${target}`,
          `New word(s): ${newWord}`,
          `Reason: ${reason || '(none)'}`,
          '',
          `Lemma Definition (TGBEL/GBL):`,
          tagState.lemmaText,
          '',
          `Morph Code (PMAD/RMAC):`,
          tagState.morphText
        ].join('\n');

        if (window.TwFiles && typeof window.TwFiles.sendCorrectionEmail === 'function') {
          window.__twEmailSent = how => {
            window.__twEmailSent = null;
            if (how === 'started') { closeSheet(); flash('Opening email…'); }
            else { btn.disabled = false; flash('Could not open email app'); }
          };
          window.TwFiles.sendCorrectionEmail(CORR_EMAIL, subject, body);
        } else {
          window.location.href = `mailto:${CORR_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
          closeSheet();
          flash('Opening email…');
        }
      } catch (e) {
        btn.disabled = false;
        flash('Could not open email');
      }
    };
  }

  /* ================================================================ commentary, dictionary, cross-references, compare */
  async function commentaryCards(box, ref, o = {}) {
    box.innerHTML = '<p class="phint">Looking for commentaries…</p>';
    const list = await api.commentaries(ref.b, ref.c, ref.v).catch(() => []);
    const rank = lv => ({ verse: 0, passage: 1, chapter: 2, book: 3 }[lv] ?? 4);
    const hits = list.filter(x => x.hit).sort((a, z) => rank(a.hit.level) - rank(z.hit.level) || (a.title || '').localeCompare(z.title || ''));
    if (o.count) o.count(hits.length);
    if (!list.length) { box.innerHTML = `<p class="phint">No commentaries yet. Import theWord (.cmt.twm) or e-Sword commentaries from More → Modules.</p><div class="pills"><button type="button" class="pill" data-new>${ic('plus', 16)} New user commentary</button></div>`; box.querySelector('[data-new]').onclick = () => TimotheosModules.newUserModuleDialog('commentary'); return; }
    if (!hits.length) { box.innerHTML = `<p class="phint">None of your ${list.length} commentaries has a note on ${esc(rn(ref))}.</p>`; return; }
    const topics = await Promise.all(hits.slice(0, 12).map(x => api.bookTopic(x.id, x.hit.id).catch(() => null)));
    box.innerHTML = hits.slice(0, 12).map((x, k) => { const t = topics[k]; const lv = x.hit.level === 'verse' ? rn(ref) : `${x.hit.level} · ${x.hit.subject}`;
      return `<article class="pcard clamp" data-id="${esc(x.id)}" data-tid="${esc(String(x.hit.id))}"><div class="psrc"><span>${esc(x.title)}</span><span class="lv">${esc(lv)}</span></div><div class="pbody entry">${t ? TimotheosTools.bodyHtml(x.id, x.hit.id, sanitize(t.html)) : '<p class="phint">(empty)</p>'}</div><div class="cardft"><button type="button" class="plink" data-more>Read all</button>${x.user ? '<button type="button" class="plink" data-edit>Edit</button>' : ''}<button type="button" class="plink" data-open>Open in Library</button></div></article>`; }).join('');
    try { TimotheosTools.applyMarks(box); } catch (e) { /* */ }
    box.onclick = e => {
      const card = e.target.closest('.pcard'); if (!card) return;
      if (e.target.closest('[data-more]')) { card.classList.toggle('clamp'); e.target.textContent = card.classList.contains('clamp') ? 'Read all' : 'Show less'; return; }
      if (e.target.closest('[data-edit]')) return TimotheosModules.editUserCommentaryDialog(card.dataset.id);
      if (e.target.closest('[data-open]')) { closeSheet(); return openModule(card.dataset.id, isNaN(+card.dataset.tid) ? card.dataset.tid : +card.dataset.tid); }
    };
  }
  function commentarySheet(ref) {
    let n = 0; const s = sheet('<div class="pcards"></div>', { title: `Commentary · ${esc(rn(ref))} <em class="cnt"></em>`, cls: 'tall' });
    commentaryCards(s.querySelector('.pcards'), ref, { count: k => { n = k; const c = $('#pSheet .cnt'); if (c) c.textContent = k ? `${k} found` : ''; } });
  }

  /** dictionary cards for a word: { word, strongs[], morphs[] } */
  async function dictCards(box, w, o = {}) {
    box.innerHTML = '<p class="phint">Looking up…</p>';
    const strongs = (w.strongs || []).filter(Boolean), morphs = (w.morphs || []).filter(Boolean);
    const word = String(w.word || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const cards = []; const bid = activeBible(); const seen = new Set();
    for (const s of strongs) {
      const r = await api.lookup('strong', s, bid).catch(() => null);
      if (r) cards.push({ k: `Strong's · ${s}`, head: lemmaOf(s, r), sub: r.subject || s, html: dropLemmaLine(sanitize(r.html), s), dict: r.dict, id: r.dictId, tid: r.id, find: s });
      else cards.push({ k: `Strong's · ${s}`, sub: s, html: '<p class="phint">No Strong\'s dictionary has this number. Import one (e.g. Strong\'s Greek / Hebrew) from More → Modules.</p>', find: s });
    }
    for (const m of morphs) { const r = await api.lookup('morph', m, bid).catch(() => null); if (r) cards.push({ k: 'Morphology', sub: m, html: sanitize(r.html), dict: r.dict, id: r.dictId, tid: r.id }); }
    const lim = o.limit || 6;
    const given = new Set(cards.map(c => c.id).filter(Boolean));   // a dictionary that already gave the Strong's / morphology entry is not asked again by the word: the same entry would show twice
    for (const q of [...new Set([word, w.lemma].filter(x => x && x.length >= 2))]) {
      const res = await api.wordLookup(q, true).catch(() => []);
      for (const r of res || []) {
        if (r.kind !== 'dictionary' || cards.length >= lim || given.has(r.id)) continue; const h = r.hits[0]; const key = r.id + '|' + h.id; if (seen.has(key)) continue; seen.add(key); given.add(r.id);
        const t = await api.bookTopic(r.id, h.id).catch(() => null);
        cards.push({ k: r.title || r.abbr, sub: (t && t.subject) || h.subject, html: t ? sanitize(t.html) : '', id: r.id, tid: h.id, find: q, approx: !h.exact });
      }
    }
    if (o.count) o.count(cards.length);
    if (!cards.length) { box.innerHTML = `<p class="phint">No dictionary has an entry for “${esc(word)}”.</p>`; return cards; }
    box.innerHTML = cards.map((c, k) => `<article class="pcard${k ? ' clamp' : ' clamp lead'}" data-k="${k}"><div class="psrc"><span>${esc(c.k)}</span>${c.dict ? `<span class="lv">${esc(c.dict)}</span>` : ''}</div>${c.head ? `<div class="lhead"><span class="lem">${esc(c.head)}</span>${/^[GH]\d+[a-z]?$/i.test(String(c.sub).trim()) ? '' : `<span class="ptr">${esc(c.sub)}</span>`}</div>` : `<h5>${esc(c.sub)}${c.approx ? ' ~' : ''}</h5>`}<div class="pbody entry">${c.html}</div><div class="cardft"><button type="button" class="plink" data-more>Read all</button>${c.id ? '<button type="button" class="plink" data-open>Open in Library</button>' : ''}${c.find ? `<button type="button" class="plink" data-find>Find ${esc(c.find)}</button>` : ''}</div></article>`).join('');
    try { TimotheosTools.applyMarks(box); } catch (e) { /* */ }
    box.onclick = e => {
      const card = e.target.closest('.pcard'); if (!card) return; const c = cards[+card.dataset.k];
      if (e.target.closest('[data-more]')) { card.classList.toggle('clamp'); e.target.textContent = card.classList.contains('clamp') ? 'Read all' : 'Show less'; return; }
      if (e.target.closest('[data-open]')) { closeSheet(); return openModule(c.id, c.tid); }
      if (e.target.closest('[data-find]')) { closeSheet(); return search({ q: c.find }); }
    };
    return cards;
  }
  /** the entry's last line "G1325 δίδωμι (didōmi) — verb" only repeats the number, the word and its sound that the card already shows: it is left out */
  function dropLemmaLine(html, key) {
    if (!/^[GH]\d+[a-z]?$/i.test(String(key || ''))) return html;
    const d = document.createElement('div'); d.innerHTML = html; const k = String(key).toUpperCase();
    const own = el => ![...el.children].some(c => /^(P|DIV|LI|TR|TABLE|UL|OL|H\d|BLOCKQUOTE)$/.test(c.tagName));
    const lines = [...d.querySelectorAll('p, div, li, tr, span.lemline')].filter(own).filter(el => {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return t.length < 160 && t.toUpperCase().startsWith(k) && /[Ͱ-Ͽἀ-῿֐-׿]/.test(t) && /[—–-]\s*\S/.test(t) && /\([^)]+\)/.test(t);
    });
    if (!lines.length) return html;
    lines[lines.length - 1].remove();
    return d.innerHTML;
  }
  function lemmaOf(key, r) {
    const d = document.createElement('div'); d.innerHTML = r.html; const t = (r.subject || '') + ' ' + (d.textContent || '').slice(0, 400);
    const m = (/^H/i.test(key) ? /[֐-׿יִ-ﭏ]+(?:[־\s][֐-׿יִ-ﭏ]+)?/ : /[Ͱ-Ͽἀ-῿̀-ͯ]+/).exec(t);
    return m ? m[0].trim() : '';
  }
  function wordSheet(w) {
    const lbl = (w.strongs && w.strongs[0]) ? `Strong's ${/^H/i.test(w.strongs[0]) ? 'Hebrew' : 'Greek'} · ${w.strongs[0]}` : `Dictionary · ${w.word || ''}`;
    const s = sheet(`<div class="pcards"></div><div class="pills"><button type="button" class="pill gold" data-lib>${ic('library', 17)} Open in Library</button><button type="button" class="pill" data-all>${ic('lexicon', 17)} All dictionaries</button><button type="button" class="pill" data-find>${ic('search', 17)} Find ${esc((w.strongs && w.strongs[0]) || w.word || '')}</button></div>`, { title: (w.strongs && w.strongs[0]) ? '<span></span>' : esc(lbl), cls: 'lex', onClose: () => $$('.pwordon').forEach(x => x.classList.remove('pwordon')) });
    let cards = [];
    dictCards(s.querySelector('.pcards'), w, { limit: 3 }).then(c => { cards = c || []; });
    s.querySelector('[data-lib]').onclick = () => { const c = cards.find(x => x.id); closeSheet(); if (c) openModule(c.id, c.tid); else library(); };
    s.querySelector('[data-all]').onclick = () => { closeSheet(); const p = pushPage({ title: w.word || (w.strongs || [])[0] || 'Dictionaries' }); p.body.innerHTML = '<div class="pcards"></div>'; dictCards(p.body.querySelector('.pcards'), w, { limit: 24 }); };
    s.querySelector('[data-find]').onclick = () => { closeSheet(); search({ q: (w.strongs && w.strongs[0]) || w.word }); };
  }

  /* the small word pop-up: a floating card with the word's dictionary entries. Drag it anywhere by its top bar; it stays
     where it was put for the next word. Tap the text elsewhere, × or Back to close it; "Dictionary" opens the big view. */
  let wpPos = null;
  function wordPopClose(fromBk) { const el = $('#pWordPop'); if (!el) return; el.remove(); $$('.pwordon').forEach(x => x.classList.remove('pwordon')); if (!fromBk) dropBack('wordpop'); }
  function wordPop(w, o = {}) {
    let el = $('#pWordPop'); const fresh = !el;
    if (!el) { el = document.createElement('div'); el.id = 'pWordPop'; el.className = 'pwpop'; document.body.appendChild(el); pushBack(fb => wordPopClose(fb), 'wordpop'); }
    const key = (w.strongs && w.strongs[0]) || w.word || '';
    el.innerHTML = `<div class="pwbar" title="Drag to move"><span class="pwgrip"></span><span class="pwt"><b>${esc(w.word || key)}</b>${(() => { const sn = (w.strongs || []).filter(Boolean), mc = (w.morphs || []).filter(Boolean); return sn.length ? `<span class="pwk"><span class="pwfrom">- from</span> ${esc(sn.join(' '))}${mc.length ? ', ' + esc(mc.join(' ')) : ''}</span>` : ''; })()}</span><button type="button" class="pwx" aria-label="Close">${ic('close', 18)}</button></div>
      <div class="pwbody"><div class="pcards"></div></div>
      <div class="pwft"><button type="button" class="pill" data-big>${ic('lexicon', 15)} Dictionary</button><button type="button" class="pill" data-find>${ic('search', 15)} Find ${esc(key)}</button></div>`;
    const cards = el.querySelector('.pcards');
    dictCards(cards, w, { limit: 3 });
    el.querySelector('.pwx').onclick = () => wordPopClose();
    el.querySelector('[data-big]').onclick = () => { wordPopClose(); setTimeout(() => (o.big || wordSheet)(w), 60); };
    el.querySelector('[data-find]').onclick = () => { wordPopClose(); search({ q: key }); };
    cards.addEventListener('click', e => { if (e.target.closest('[data-open], [data-find]')) wordPopClose(); });
    // where: the place it was dragged to, else just under (or above) the word
    const W = innerWidth, Hh = innerHeight, pw = Math.min(360, W - 24);
    el.style.width = pw + 'px';
    if (wpPos) place(el, wpPos.x, wpPos.y);
    else if (fresh || !o.keep) { const r = w.el && w.el.getBoundingClientRect ? w.el.getBoundingClientRect() : { left: 12, bottom: Hh / 3, top: Hh / 3 };
      const ph = Math.min(Hh * .5, 420); let y = r.bottom + 8; if (y + ph > Hh - 12) y = Math.max(12, r.top - ph - 8); place(el, r.left, y); }
    drag(el, el.querySelector('.pwbar'));
    return el;
  }
  function place(el, x, y) {
    const W = innerWidth, Hh = innerHeight, w = el.offsetWidth || 300, h = Math.min(el.offsetHeight || 200, Hh - 24);
    el.style.left = Math.round(Math.min(Math.max(8, x), W - w - 8)) + 'px'; el.style.top = Math.round(Math.min(Math.max(8, y), Hh - Math.min(h, 120) - 8)) + 'px';
  }
  function drag(el, bar) {
    bar.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return; e.preventDefault();
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; try { bar.setPointerCapture(e.pointerId); } catch (x) { /* */ }
      el.classList.add('moving');
      // it follows the finger freely (also off the screen); let go with more than half of it outside and it closes
      const mv = ev => { el.style.left = Math.round(ev.clientX - dx) + 'px'; el.style.top = Math.round(ev.clientY - dy) + 'px'; el.classList.toggle('leaving', window.PUI_wpOff(el)); };
      const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); el.classList.remove('moving', 'leaving');
        if (window.PUI_wpOff(el)) { wordPopClose(); return; }
        place(el, parseFloat(el.style.left), parseFloat(el.style.top)); wpPos = { x: parseFloat(el.style.left), y: parseFloat(el.style.top) }; };
      bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
    });
  }

  async function xrefList(box, ref) {
    box.innerHTML = '<p class="phint">Looking for cross-references…</p>';
    const all = await api.xrefsChapter(ref.b, ref.c).catch(() => ({})); const refs = all[ref.v] || [];
    if (!refs.length) { box.innerHTML = `<p class="phint">No cross-references on ${esc(rn(ref))}.</p><div class="pills"><button type="button" class="pill" data-add>${ic('plus', 16)} Add a cross-reference</button></div>`; box.querySelector('[data-add]').onclick = () => { closeSheet(); TimotheosModules.addXref(ref.v); }; return 0; }
    const items = await Promise.all(refs.slice(0, 40).map(async r => ({ r, html: await versePreview(r.b, r.c, r.v, r.v + r.span).catch(() => '') })));
    box.innerHTML = items.map(({ r, html }) => { const d = document.createElement('div'); d.innerHTML = html; d.querySelectorAll('sup').forEach(z => z.remove()); const h = d.querySelector('h4'); const label = h ? h.textContent : rn(r); if (h) h.remove();
      return `<button type="button" class="pxrow" data-go="${r.b}.${r.c}.${r.v}"><b>${esc(label)}${r.back ? ' ↩' : ''}${r.user ? ' ★' : ''}</b><span>${esc(text(d.innerHTML)).slice(0, 220)}</span></button>`; }).join('') + `<div class="pills"><button type="button" class="pill" data-add>${ic('plus', 16)} Add a cross-reference</button></div>`;
    box.onclick = e => { const g = e.target.closest('[data-go]'); if (g) { closeSheet(); go(parseKey(g.dataset.go)); } if (e.target.closest('[data-add]')) { closeSheet(); TimotheosModules.addXref(ref.v); } };
    return refs.length;
  }
  function xrefSheet(ref) { const s = sheet('<div class="pxr"></div>', { title: `Cross-references · ${esc(rn(ref))}`, cls: 'tall' }); xrefList(s.querySelector('.pxr'), ref); }

  async function compareSheet(ref) {
    const s = sheet('<div class="pcmp"><p class="phint">Reading the verse in your Bibles…</p></div>', { title: `Compare · ${esc(rn(ref))}`, cls: 'tall' });
    const open = state.settings.openBibles || []; const ids = [...new Set([...open, ...state.modules.bibles.map(b => b.id)])].slice(0, 16);
    const rows = [];
    for (const id of ids) { try { const r = await TimotheosStudy.verseText(id, ref.b, ref.c, ref.v); const t = r && (r.text || (r.vs && r.vs.map(x => x.text).join(' ')) || (Array.isArray(r) ? r.map(x => x.text).join(' ') : '')); if (t) rows.push({ id, t }); } catch (e) { /* not in this Bible */ } }
    const box = s.querySelector('.pcmp'); if (!box) return;
    box.innerHTML = rows.length ? rows.map(x => `<div class="cmp"><b>${esc(bibleAbbr(x.id) || x.id)}</b><p>${esc(x.t)}</p></div>`).join('') : '<p class="phint">This verse is not in your other Bibles.</p>';
  }
  function bookmarkSheet(ref) {
    const bm = ud().bookmarks || {}; const at = d => bm[d === 0 ? 9 : d - 1];
    const s = sheet(`<p class="phint">Put ${esc(rn(ref))} on a bookmark key (1–0). Tap a key that is in use to replace it.</p><div class="bmgrid">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(d => `<button type="button" data-d="${d}"><b>${d}</b><small>${at(d) ? esc(rn(at(d))) : 'empty'}</small></button>`).join('')}</div>`, { title: 'Bookmark' });
    s.onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; closeSheet(); if (state.ref.v !== ref.v) selectVerse(ref.v, false); setBookmark(+b.dataset.d); };
  }

  /* ================================================================ Go to: book → chapter (→ verse) */
  function books(filter) { return navList().filter(b => !filter || filter === 'all' || b.grp === filter || (filter === 'AP' && b.grp === 'APX')); }
  /** Quiet Reader: a grid of book names, then the chapters */
  function goSheetGrid(o = {}) {   // o.book: open straight on that book's chapters
    const groups = [...new Set(navList().map(b => b.grp))]; const hasAp = groups.some(g => g === 'AP' || g === 'APX');
    const cur = bookOf(state.ref.b);
    const s = sheet(`<div class="pseg" data-seg>${[['OT', 'Old Testament'], ['all', 'All'], ['NT', 'New'], ...(hasAp ? [['AP', 'Apocrypha']] : [])].map(([k, l]) => `<button type="button" data-f="${k}" class="${k === 'all' ? 'on' : ''}">${l}</button>`).join('')}</div><div class="gbody"></div>`, { title: o.title || 'Go to <em>Book · Chapter · Verse</em>', cls: 'go tall' });
    const body = s.querySelector('.gbody'); let f = 'all', selB = 0, selC = 0;
    const showBooks = () => { body.innerHTML = `<div class="bgrid">${books(f).map(b => `<button type="button" data-b="${b.id}" class="${cur && b.id === cur.id ? 'hl' : ''}">${esc(b.abbr || b.name)}</button>`).join('')}</div>`; const h = body.querySelector('.hl'); if (h) h.scrollIntoView({ block: 'center' }); };
    const chLblP = (b, c) => +c === 0 ? (+b === 71 ? 'Prol.' : '0') : c;
    const showCh = b => { const k = bookOf(b); body.innerHTML = `<div class="ghead"><button type="button" class="pib" data-backb>${ic('chevL', 20)}</button><b>${esc(k.name)}</b></div><div class="cgrid">${k.chapterList.map(c => `<button type="button" data-c="${c}" class="${b === state.ref.b && c === state.ref.c ? 'hl' : ''}">${chLblP(b, c)}</button>`).join('')}</div>`; selB = b; };
    const showVs = (b, c) => { const n = verseCountOf(b, c); if (!n) { closeSheet(); return go({ b, c, v: 1 }); }
      body.innerHTML = `<div class="ghead"><button type="button" class="pib" data-backc>${ic('chevL', 20)}</button><b>${esc(chapterTitle(b, c))}</b><small>choose a verse</small></div><div class="cgrid">${Array.from({ length: n }, (_, k) => `<button type="button" data-v="${k + 1}">${k + 1}</button>`).join('')}</div>`; selC = c; };
    showBooks(); if (o.book && bookOf(o.book)) showCh(o.book);
    s.addEventListener('click', e => {
      const t = e.target.closest('[data-f]'); if (t) { f = t.dataset.f; $$('[data-f]', s).forEach(x => x.classList.toggle('on', x === t)); return showBooks(); }
      if (e.target.closest('[data-backb]')) return showBooks();
      if (e.target.closest('[data-backc]')) return showCh(selB);
      const c = e.target.closest('[data-c]'); if (c) { if (o.askVerse) return showVs(selB, +c.dataset.c); closeSheet(); return go({ b: selB, c: +c.dataset.c, v: 1 }); }
      const v = e.target.closest('[data-v]'); if (v) { closeSheet(); return go({ b: selB, c: selC, v: +v.dataset.v }); }
      const b = e.target.closest('[data-b]'); if (b) return showCh(+b.dataset.b);
    });
    // a long press on a chapter number asks for the verse
    let lp = null; s.addEventListener('touchstart', e => { const c = e.target.closest('[data-c]'); if (!c) return; lp = setTimeout(() => { lp = 'done'; showVs(selB, +c.dataset.c); }, 480); }, { passive: true });
    s.addEventListener('touchend', e => { if (lp === 'done') { e.preventDefault(); } clearTimeout(lp); lp = null; });
  }
  function verseCountOf(b, c) { try { return typeof verseCount === 'function' ? verseCount(b, c) : 0; } catch (e) { return 0; } }
  const recents = () => { const out = []; const seen = new Set([`${state.ref.b}.${state.ref.c}`]); for (const r of [...(state.back || [])].reverse()) { const k = `${r.b}.${r.c}`; if (seen.has(k)) continue; seen.add(k); out.push(r); if (out.length >= 6) break; } return out; };
  /** Clear Tabs: type a reference, a recent place, or Book → Chapter */
  function goSheetList() {
    const s = sheet(`<label class="pfield">${ic('search', 18)}<input id="pRefQ" type="text" placeholder="Type a reference — Ps 23, Jn 3:16" autocomplete="off" spellcheck="false" enterkeyhint="go"></label>
      ${recents().length ? `<h4 class="sec">Recent ${ic('history', 16)}</h4><div class="pchips">${recents().map(r => `<button type="button" class="pchip" data-go="${r.b}.${r.c}.${r.v || 1}">${esc(rn({ b: r.b, c: r.c, v: r.v || 1 }))}</button>`).join('')}</div>` : ''}
      <h4 class="sec">Books <span>${[...new Set(navList().map(b => GRP[b.grp] && b.grp))].filter(Boolean).map(g => ({ OT: 'OT', NT: 'NT', AP: 'Apocrypha', APX: 'Other' }[g])).join(' · ')}</span></h4><div class="gbody"></div>`, { cls: 'go tall' });
    const body = s.querySelector('.gbody'); let selB = 0;
    const showBooks = () => { body.innerHTML = `<div class="rows">${navList().map(b => `<button type="button" class="prr${b.id === state.ref.b ? ' hl' : ''}" data-b="${b.id}">${ic('book', 18)}<span>${esc(b.name)}</span></button>`).join('')}</div>`; };
    const showCh = b => { const k = bookOf(b); selB = b; body.innerHTML = `<div class="rows"><button type="button" class="prr hl" data-backb>${ic('book', 18)}<span>${esc(k.name)}</span><small>choose a chapter</small></button></div><div class="cgrid">${k.chapterList.map(c => `<button type="button" data-c="${c}" class="${b === state.ref.b && c === state.ref.c ? 'hl' : ''}">${+c === 0 ? (b === 71 ? 'Prol.' : '0') : c}</button>`).join('')}</div>`; };
    showBooks();
    const q = s.querySelector('#pRefQ');
    q.onkeydown = async e => { if (e.key !== 'Enter') return; e.preventDefault(); const r = await api.parseRef(q.value).catch(() => null); if (r && r.b) { closeSheet(); go({ b: r.b, c: r.c != null ? r.c : 1, v: r.v || 1 }); } else flash('Not a reference: ' + q.value); };
    q.oninput = () => { const t = q.value.trim().toLowerCase(); if (!t || /\d/.test(t)) return showBooks(); body.innerHTML = `<div class="rows">${navList().filter(b => b.name.toLowerCase().startsWith(t) || (b.abbrs || []).some(a => a.toLowerCase().startsWith(t))).map(b => `<button type="button" class="prr" data-b="${b.id}">${ic('book', 18)}<span>${esc(b.name)}</span></button>`).join('') || '<p class="phint">No book starts with that.</p>'}</div>`; };
    s.addEventListener('click', e => {
      const g = e.target.closest('[data-go]'); if (g) { closeSheet(); return go(parseKey(g.dataset.go)); }
      if (e.target.closest('[data-backb]')) return showBooks();
      const c = e.target.closest('[data-c]'); if (c) { closeSheet(); return go({ b: selB, c: +c.dataset.c, v: 1 }); }
      const b = e.target.closest('[data-b]'); if (b) return showCh(+b.dataset.b);
    });
  }

  /* ================================================================ Bible view: choose the Bible, view options, look */
  function viewBtn(a) { const sec = $(`#workbench .bv[data-i="${state.active}"]`) || $('#workbench .bv'); return sec && sec.querySelector(`[data-a="${a}"]`); }
  function viewAction(a) { const b = viewBtn(a); if (b) { b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); b.click(); } return !!b; }
  const chooseBible = () => viewAction('bible');
  /* the text's side margins and line height, three levels each (kept on this device) */
  const RD = { m: [['Narrow', '6px'], ['Normal', '26px'], ['Wide', '46px']], l: [['Tight', '1.27'], ['Normal', '1.72'], ['Roomy', '2']] };
  const rdGet = () => { try { const o = JSON.parse(localStorage.getItem('tw.rd') || '{}'); return { m: [0, 1, 2].includes(o.m) ? o.m : 1, l: [0, 1, 2].includes(o.l) ? o.l : 1 }; } catch (e) { return { m: 1, l: 1 }; } };
  function rdApply() { const o = rdGet(); root.style.setProperty('--rd-mx', RD.m[o.m][1]); root.style.setProperty('--rd-ex', o.m === 0 ? '0px' : ''); root.style.setProperty('--rd-lh', RD.l[o.l][1]); }
  function rdSet(k, i) { const o = rdGet(); o[k] = i; try { localStorage.setItem('tw.rd', JSON.stringify(o)); } catch (e) { /* not kept */ } rdApply(); }
  rdApply();
  /** the font of one Bible view: the phone's own list (each name shown in its font), for that view only */
  function fontSheet(i) {
    const v = views()[i]; if (!v) return;
    const fonts = TimotheosOptions.fonts(); const fq = f => String(f).replace(/['\\"<>]/g, '');
    const row = (f, l) => `<button type="button" class="prr${(v.font || '') === f ? ' on' : ''}" data-font="${esc(f)}"><span style="${f ? `font-family:'${fq(f)}', serif` : ''}">${esc(l)}</span>${(v.font || '') === f ? ic('check', 18) : ''}</button>`;
    const s = sheet(`<div class="rows">${row('', 'As in Options')}${fonts.map(f => row(f, f)).join('')}</div>`, { title: 'Font · ' + esc(bibleAbbr(v.bible) || '') });
    s.addEventListener('click', e => {
      const b = e.target.closest('[data-font]'); if (!b) return;
      const vv = views()[i]; if (!vv) return closeSheet();
      if (b.dataset.font) vv.font = b.dataset.font; else delete vv.font;
      storeViews(); ensurePanes(); closeSheet(); flash('Font: ' + (b.dataset.font || 'as in Options'));
    });
  }
  /** the text format sheet for one Bible view (with two Bibles on screen, each has its own) */
  function formatFor(i) { if (i != null) par.focus(i); readingSheet(); }
  function readingSheet() {
    const iv = state.active;   // the view this sheet is for (kept: a tap elsewhere must not move it to the other Bible)
    const v = views()[state.active] || {}; const sh = Object.assign({ paragraph: true }, state.settings.show, v.show || {});
    sh.paragraph = sh.paragraph !== false;
    const tog = (k, l, i) => `<button type="button" class="tgl${sh[k] ? ' on' : ''}" data-show="${k}">${ic(i, 20)}<span>${l}</span></button>`;
    const s = sheet(`<div class="prow"><span>Bible</span><span class="pbi"><button type="button" class="pchip" data-x="bible">${esc(bibleAbbr() || 'Choose')} ${ic('chevD', 14)}</button><button type="button" class="pib" data-x="info" aria-label="About this Bible (module information)">${ic('info', 20)}</button></span></div>
      <div class="prow"><span>Text size</span><span class="stepper"><button type="button" class="pib" data-z="-1">${ic('textDown', 20)}</button><b>${Math.round((v.zoom || 1) * 100)}%</b><button type="button" class="pib" data-z="1">${ic('textUp', 20)}</button></span></div>
      <div class="prow pr3"><span>Margins</span><div class="pseg" data-rd="m">${RD.m.map((x, i) => `<button type="button" data-i="${i}" class="${rdGet().m === i ? 'on' : ''}">${x[0]}</button>`).join('')}</div></div>
      <div class="prow pr3"><span>Line height</span><div class="pseg" data-rd="l">${RD.l.map((x, i) => `<button type="button" data-i="${i}" class="${rdGet().l === i ? 'on' : ''}">${x[0]}</button>`).join('')}</div></div>
      <div class="prow pr3"><span>Align</span><div class="pseg palign">${['left', 'center', 'justify', 'right'].map(k => `<button type="button" data-al="${k}" class="${(v.align || 'left') === k ? 'on' : ''}" aria-label="${window.TimotheosAlign ? TimotheosAlign.names[k][0] : k}">${window.TimotheosAlign ? TimotheosAlign.icon(k, 18) : k}</button>`).join('')}</div></div>
      <div class="prow pr3"><span>Verses</span><div class="pseg" data-para><button type="button" data-p="1" class="${sh.paragraph ? 'on' : ''}">¶ Paragraphs</button><button type="button" data-p="0" class="${!sh.paragraph ? 'on' : ''}">One per line</button></div></div>
      <h4 class="sec">Show in the text</h4><div class="tgls">${tog('strongs', "Strong's", 'lexicon')}${tog('morph', 'Morphology', 'hash')}${tog('columns', 'Interlinear', 'compare')}${tog('footnotes', 'Footnotes', 'note')}${tog('headings', 'Headings', 'outline')}${tog('woj', 'Words of Jesus', 'fontColor')}${tog('added', 'Added words', 'type')}${tog('xrefs', 'Cross-refs', 'xref')}${tog('highlights', 'My highlights', 'highlight')}${tog('notes', 'My notes', 'note')}${tog('tags', 'Module tags (developer)', 'cmd')}</div>
      <h4 class="sec">This view</h4><div class="pills"><button type="button" class="pill" data-x="font">${ic('type', 16)} Font</button><button type="button" class="pill" data-x="hfont">${ic('outline', 16)} Heading font</button><button type="button" class="pill" data-x="fcolor">${ic('fontColor', 16)} Text colour</button><button type="button" class="pill" data-x="selbg">${ic('verseBg', 16)} Active verse colour</button><button type="button" class="pill" data-x="pen">${ic('highlighter', 16)} Highlighter pen</button><button type="button" class="pill" data-x="ul">${ic('underline', 16)} Underline pen</button><button type="button" class="pill${v.linked ? ' on' : ''}" data-x="link">${ic('link', 16)} Move with other views</button><button type="button" class="pill" data-x="vn">${ic('hash', 16)} Verse numbers</button><button type="button" class="pill" data-x="menu">${ic('menu', 16)} All view options</button><button type="button" class="pill" data-x="info">${ic('info', 16)} About this Bible</button></div>`, { title: 'Reading view' });
    s.addEventListener('click', e => {
      const z = e.target.closest('[data-z]'); if (z) { zoomView(state.active, +z.dataset.z); const vv = views()[state.active] || {}; z.parentNode.querySelector('b').textContent = Math.round((vv.zoom || 1) * 100) + '%'; return; }
      const al = e.target.closest('[data-al]'); if (al) { setTextAlign(state.active, al.dataset.al); al.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === al)); return; }
      const pb = e.target.closest('[data-para] > button'); if (pb) { const on = pb.dataset.p === '1'; setShow('paragraph', on); pb.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === pb)); flash(on ? 'Paragraph mode: ON (flowing paragraphs)' : 'Paragraph mode: OFF (one verse per line)'); return; }
      const rb = e.target.closest('[data-rd] > button'); if (rb) { rdSet(rb.parentNode.dataset.rd, +rb.dataset.i); rb.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === rb)); return; }
      const t = e.target.closest('[data-show]'); if (t) { const on = !t.classList.contains('on'); setShow(t.dataset.show, on); t.classList.toggle('on', on); return; }
      const x = e.target.closest('[data-x]'); if (!x) return; const a = x.dataset.x;
      if (a === 'link') { toggleLink(state.active); x.classList.toggle('on'); return; }
      if (a === 'vn') { const ap = TimotheosOptions.appearance(); const vv = views()[state.active] || {}; setVerseNumbers(state.active, (vv.vnPos || ap.vnPos) === 'hidden'); return; }
      if (a === 'font') { closeSheet(); setTimeout(() => fontSheet(iv), 120); return; }
      closeSheet(); setTimeout(() => viewAction(a), 120);
    });
  }

  /* ================================================================ Library */
  const KIND = [['dictionary', 'Dictionaries'], ['commentary', 'Commentaries'], ['book', 'Books'], ['devotional', 'Daily'], ['map', 'Maps'], ['readingplan', 'Plans']];
  const COVER = ['#8a3a33', '#3f5b4a', '#a98545', '#40506e', '#6e4a6a', '#2f6a6a', '#7a5a2a', '#4f5f8a'];
  const coverOf = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return COVER[Math.abs(h) % COVER.length]; };
  function libraryInto(box, o = {}) {
    const mods = (state.modules.books || []).filter(b => !b.hidden);
    const G = window.TimotheosLibGroups;
    let kinds = G ? G.shown(mods).map(g => [g.id, g.name]) : KIND.filter(([k]) => mods.some(m => m.kind === k));   // the Library groups (the same as on the computer)
    let cur = o.kind ? (G ? 'k:' + o.kind : o.kind) : (kinds[0] || [])[0];
    if (!kinds.some(([k]) => k === cur)) cur = (kinds[0] || [])[0];
    const draw = () => {
      if (G) { kinds = G.shown(mods).map(g => [g.id, g.name]); if (!kinds.some(([k]) => k === cur)) cur = (kinds[0] || [])[0]; }
      // locked modules (they open only in theWord) come last; modules with the same name show their file name
      const tl = m => m.title || m.name.replace(/\.[^.]+(\.twm)?$/i, '');
      const list = G ? G.members(cur, mods) : mods.filter(m => m.kind === cur).sort((a, z) => (!!a.locked - !!z.locked) || (a.title || a.name).localeCompare(z.title || z.name));
      box.innerHTML = `${kinds.length > 1 ? `<div class="pseg scroll">${kinds.map(([k, l]) => `<button type="button" data-k="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
        <div class="mods">${list.map(m => { const t = m.title || m.name.replace(/\.[^.]+(\.twm)?$/i, ''); return `<button type="button" class="mod${m.locked ? ' locked' : ''}" data-id="${esc(m.id)}"><span class="cov" style="background:${coverOf(t)}">${esc((m.abbr || t).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase())}</span><span class="mt"><b>${esc(t)}</b><span>${m.locked ? 'locked — opens only in theWord' : `${m.totalTopics ? m.totalTopics.toLocaleString() + ' entries · ' : ''}${esc((KIND.find(x => x[0] === m.kind) || [])[1] || m.kind)}${m.user ? ' · your own · editable' : ''}`}${window.dupFile(list, m, tl) ? ' · ' + esc(window.dupFile(list, m, tl)) : ''}</span></span>${ic('chevR', 18)}</button>`; }).join('') || '<p class="phint">No modules of this kind. Import theWord or e-Sword modules from More → Modules.</p>'}</div>
        <div class="pills"><button type="button" class="pill" data-import>${ic('import', 16)} Import modules</button><button type="button" class="pill" data-newmod>${ic('plus', 16)} New user module</button><button type="button" class="pill" data-getmods>${ic('info', 16)} Where to get modules</button>${G ? `<button type="button" class="pill" data-groups>${ic('sidebar', 16)} Groups…</button>` : ''}</div>`;
    };
    draw();
    box.onclick = e => {
      const k = e.target.closest('[data-k]'); if (k) { cur = k.dataset.k; return draw(); }
      if (e.target.closest('[data-getmods]')) return runCommand('getModules');
      if (e.target.closest('[data-groups]')) return G.manage().then(ch => { if (ch) draw(); });
      const m = e.target.closest('.mod'); if (m) { if (m.classList.contains('locked')) return flash('This module is locked: it opens only in theWord'); return openModule(m.dataset.id); }
      if (e.target.closest('[data-import]')) return TimotheosModules.importModules();
      const ck = String(cur || '').replace(/^k:/, '');
      if (e.target.closest('[data-newmod]')) return TimotheosModules.newUserModuleDialog(ck === 'book' ? 'book' : ck === 'dictionary' ? 'dictionary' : 'commentary');
    };
  }
  function library() { const p = pushPage({ reopen: () => library(), title: 'Library', big: true, actions: `<button type="button" class="pib" data-x="import" aria-label="Import">${ic('import', 22)}</button><button type="button" class="pib" data-x="bsearch" aria-label="Search the books">${ic('search', 22)}</button>` });
    const box = document.createElement('div'); p.body.appendChild(box); libraryInto(box); wireLibBar(p.bar); return p; }
  function wireLibBar(bar) { bar.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (!x) return; if (x.dataset.x === 'import') TimotheosModules.importModules(); if (x.dataset.x === 'bsearch') search({ mode: 'books' }); }); }
  /** a module: its topics (with the filter), then a topic */
  async function openModule(id, tid, restoreScroll = 0) {
    const info = (state.modules.books || []).find(b => b.id === id) || {};
    const title = info.title || info.name || 'Module';
    const curTidOf = () => {
      if (window.TimotheosModules && TimotheosModules.lib && TimotheosModules.lib.cur === id && TimotheosModules.lib.curTid != null) return TimotheosModules.lib.curTid;
      const li = document.querySelector('#libTopics li.cur'); return li ? (isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid) : tid;
    };
    const rememberBook = () => {
      const ct = curTidOf();
      saveLastBook({ id, tid: ct != null ? ct : tid, title, scrollTop: p.body ? p.body.scrollTop : 0 });
    };
    const p = pushPage({ reopen: () => openModule(id, lastBook && lastBook.id === id ? lastBook.tid : tid, lastBook && lastBook.id === id ? (lastBook.scrollTop || 0) : 0), title, actions: `<button type="button" class="pib" data-x="speak" aria-label="Read aloud">${ic('speaker', 22)}</button><button type="button" class="pib" data-x="menu" aria-label="More">${ic('more', 22)}</button>`, cls: 'modpage' });
    p.body.innerHTML = '<div class="mtop"></div><div class="mentry hidden"><div class="mehead"><button type="button" class="pchip" data-x="list">' + ic('chevL', 14) + ' All topics</button><span class="grow"></span><button type="button" class="pib" data-x="prev" aria-label="Previous topic">' + ic('chevL', 20) + '</button><button type="button" class="pib" data-x="next" aria-label="Next topic">' + ic('chevR', 20) + '</button></div><div class="mebody nodrag"></div><div class="menav"><button type="button" data-x="prev"><small>Previous</small><span></span></button><button type="button" data-x="next"><small>Next</small><span></span></button></div><div class="pills mefoot"><button type="button" class="pill" data-x="find">' + ic('search', 15) + ' Find in Bible</button><button type="button" class="pill" data-x="copy">' + ic('copy', 15) + ' Copy</button><button type="button" class="pill nophone" data-x="print">' + ic('print', 15) + ' Print</button></div></div>';
    const top = p.body.querySelector('.mtop'), entry = p.body.querySelector('.mentry'), ebody = p.body.querySelector('.mebody');
    const backs = [borrow($('#libFilter'), top), borrow($('#libCount'), top), borrow($('#libTopics'), top), borrow($('#libBody'), ebody)];
    $('#libFilter').placeholder = 'Find a topic…';
    const pageRef = stack[stack.length - 1];
    pageRef.o.captureBook = () => { const ct = curTidOf(); const snap = { id, tid: ct != null ? ct : tid, title, scrollTop: p.body ? p.body.scrollTop : 0 }; saveLastBook(snap); return snap; };
    pageRef.o.onClose = () => { rememberBook(); if (window.TimotheosTv && TimotheosTv.clearBookMode) TimotheosTv.clearBookMode(); backs.reverse().forEach(f => f()); };
    const tvBookTopic = () => { const e = $('#libBody .entry'); return (e && e.dataset.subject) || title; };
    const syncBookTv = () => {
      if (!window.TimotheosTv || !TimotheosTv.isLive || !TimotheosTv.isLive()) return;
      if (entry.classList.contains('hidden')) return;
      TimotheosTv.onBookScrolled({ topic: tvBookTopic(), modTitle: title, bodyEl: $('#libBody'), scrollEl: p.body });
    };
    const syncTopicNav = () => {
      const items = [...document.querySelectorAll('#libTopics li[data-tid]')].filter(li => !li.hidden);
      const curIdx = items.findIndex(li => li.classList.contains('cur'));
      const prevLi = curIdx > 0 ? items[curIdx - 1] : null;
      const nextLi = curIdx >= 0 && curIdx < items.length - 1 ? items[curIdx + 1] : null;
      const cleanTxt = li => li ? (li.textContent || '').replace(/^[▸▾•\s]+/, '').trim() : '';
      const hasPrev = !!prevLi, hasNext = !!nextLi;
      entry.querySelectorAll('[data-x="prev"]').forEach(b => { b.disabled = !hasPrev; });
      entry.querySelectorAll('[data-x="next"]').forEach(b => { b.disabled = !hasNext; });
      const pSpan = entry.querySelector('.menav [data-x="prev"] span');
      const nSpan = entry.querySelector('.menav [data-x="next"] span');
      if (pSpan) pSpan.textContent = hasPrev ? cleanTxt(prevLi) : 'First topic';
      if (nSpan) nSpan.textContent = hasNext ? cleanTxt(nextLi) : 'Last topic';
    };
    const showEntry = (on, keepScroll) => { entry.classList.toggle('hidden', !on); top.classList.toggle('hidden', on); if (!keepScroll) p.body.scrollTop = 0; rememberBook(); if (on) { syncTopicNav(); setTimeout(() => { syncTopicNav(); syncBookTv(); }, 80); } };
    p.body.addEventListener('scroll', debounce(() => { rememberBook(); syncBookTv(); }, 120), { passive: true });
    // Long-hold (or right-click) on any word in Book view: Dictionary lookup, Find in Bible, or Copy to clipboard
    const openBookWordMenu = (cx, cy) => {
      const sel = (TimotheosModules.selectedText && TimotheosModules.selectedText()) || '';
      const w = sel || (TimotheosModules.wordAt && TimotheosModules.wordAt({ clientX: cx, clientY: cy })) || '';
      const clean = String(w || '').trim();
      if (!clean) return false;
      const s = sheet(`<div class="rows">
        <button type="button" class="prr" data-bw="dict">${ic('lexicon', 20)}<span>Word lookup (Dictionary)</span><small>Look up “${esc(clean)}”</small></button>
        <button type="button" class="prr" data-bw="find">${ic('search', 20)}<span>Find in Bible</span><small>Search “${esc(clean)}”</small></button>
        <button type="button" class="prr" data-bw="copy">${ic('copy', 20)}<span>Copy to clipboard</span><small>“${esc(clean)}”</small></button>
      </div>`, { title: `“${esc(clean)}”` });
      s.onclick = ev => {
        const b = ev.target.closest('[data-bw]'); if (!b) return;
        const a = b.dataset.bw; closeSheet();
        if (a === 'dict') setTimeout(() => wordSheet({ word: clean, strongs: [], morphs: [] }), 60);
        else if (a === 'find') setTimeout(() => search({ q: clean }), 60);
        else if (a === 'copy') api.copyText(clean).then(() => flash('Copied: ' + clean)).catch(() => flash('Copied'));
      };
      return true;
    };
    const stepBookTopic = dir => {
      const before = curTidOf();
      TimotheosModules.stepTopic(dir);
      setTimeout(() => {
        if (curTidOf() !== before) {
          p.body.scrollTop = 0;
          rememberBook();
          syncTopicNav();
          setTimeout(() => { syncTopicNav(); syncBookTv(); }, 80);
        }
      }, 0);
    };
    let bwLp = null, bwHeld = false, bwX = 0, bwY = 0, bwSw = null;
    ebody.addEventListener('touchstart', e => {
      if (!e.touches || e.touches.length !== 1 || e.target.closest('button, input, select, textarea')) { bwSw = null; return; }
      bwHeld = false;
      bwX = e.touches[0].clientX; bwY = e.touches[0].clientY;
      bwSw = { x: bwX, y: bwY, t: Date.now(), target: e.target };
      clearTimeout(bwLp);
      bwLp = setTimeout(() => {
        bwLp = null;
        if (openBookWordMenu(bwX, bwY)) { bwHeld = true; bwSw = null; }
      }, 480);
    }, { passive: true });
    ebody.addEventListener('touchmove', e => {
      if (!e.touches || e.touches.length !== 1) { bwSw = null; clearTimeout(bwLp); bwLp = null; return; }
      if (bwLp && (Math.abs(e.touches[0].clientX - bwX) > 10 || Math.abs(e.touches[0].clientY - bwY) > 10)) { clearTimeout(bwLp); bwLp = null; }
    }, { passive: true });
    ebody.addEventListener('touchend', e => {
      clearTimeout(bwLp); bwLp = null;
      if (bwHeld) { bwSw = null; e.preventDefault(); setTimeout(() => { bwHeld = false; }, 350); return; }
      const sw = bwSw; bwSw = null;
      if (!sw || !e.changedTouches || e.changedTouches.length !== 1) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
      if (Math.abs(dx) >= 70 && Math.abs(dy) <= Math.abs(dx) * 0.5 && Date.now() - sw.t <= 800) {
        if (canScroll(sw.target, ebody, dx > 0 ? 'right' : 'left')) return;
        stepBookTopic(dx < 0 ? 1 : -1);
      }
    }, { passive: false });
    ebody.addEventListener('touchcancel', () => { clearTimeout(bwLp); bwLp = null; bwHeld = false; bwSw = null; }, { passive: true });
    ebody.addEventListener('contextmenu', e => {
      if (e.target.closest('button, input, select')) return;
      clearTimeout(bwLp); bwLp = null;
      if (bwHeld) { e.preventDefault(); return; }
      if (openBookWordMenu(e.clientX, e.clientY)) e.preventDefault();
    });
    $('#libTopics').addEventListener('click', e => { const li = e.target.closest('li[data-tid]'); if (!li) return;
      if (li.classList.contains('parent') && e.clientX - li.getBoundingClientRect().left < parseInt(li.style.paddingLeft)) return;   // the arrow only opens or closes the branch
      setTimeout(() => showEntry(true), 0); });
    p.body.addEventListener('click', e => {
      const x = e.target.closest('[data-x]'); if (!x) return; const a = x.dataset.x;
      if (a === 'list') showEntry(false);
      else if (a === 'prev') stepBookTopic(-1);
      else if (a === 'next') stepBookTopic(1);
      else if (a === 'find') { const e = $('#libBody .entry'), h = $('#libBody h4'); search({ q: (e && e.dataset.subject) || (h ? h.textContent : '') }); }
      else if (a === 'copy') { const b = $('#libBody'); api.copyText(b.innerText, b.innerHTML).then(() => flash('Copied')); }
      else if (a === 'print') $('#libPrint').click();
    });
    p.bar.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (!x) return;
      if (x.dataset.x === 'speak') $('#libSpeak').click();
      if (x.dataset.x === 'menu') moduleMenu(info);
    });
    const sameMod = TimotheosModules.lib.cur === id;
    await TimotheosModules.openBookModule(id, tid);
    if (sameMod && $('#libFilter').value) { $('#libFilter').value = ''; $('#libFilter').dispatchEvent(new Event('input', { bubbles: true })); }   // the whole list again
    const showing = tid != null || info.kind === 'devotional' || info.kind === 'commentary' || !!$('#libBody .entry');
    showEntry(showing, restoreScroll > 0);
    if (tid == null && info.kind !== 'devotional' && info.kind !== 'commentary') showEntry(false);
    else if (restoreScroll > 0) requestAnimationFrame(() => { p.body.scrollTop = restoreScroll; });
    rememberBook();
    return p;
  }
  function moduleMenu(info) {
    const btn = (id, i, l) => `<button type="button" class="pill" data-b="${id}">${ic(i, 16)} ${l}</button>`;
    const user = !!info.user;
    const s = sheet(`<div class="pills">${btn('libBack', 'back', 'Topic read before')}${!$('#libToday').classList.contains('hidden') ? btn('libToday', 'calendar', "Today's reading") : ''}${btn('libExport', 'import', 'Export topics')}${btn('libInfo', 'info', 'Properties')}${btn('libCompress', 'compress', 'Make the file smaller')}${btn('libPrint', 'print', 'Print')}</div>
      ${user ? `<h4 class="sec">Your own module</h4><div class="pills">${btn('libAddTopic', 'plus', 'New topic')}${info.kind === 'book' ? btn('libAddSub', 'plus', 'New sub-topic') : ''}${btn('libEditTopic', 'edit', 'Edit topic')}${btn('libRenameTopic', 'type', 'Rename')}${btn('libMoveUp', 'up', 'Move up')}${btn('libMoveDown', 'down', 'Move down')}${btn('libDelTopic', 'close', 'Delete topic')}</div>` : ''}`, { title: esc(info.title || 'Module') });
    s.onclick = e => { const b = e.target.closest('[data-b]'); if (!b) return; closeSheet(); setTimeout(() => { const t = document.getElementById(b.dataset.b); if (t) t.click(); }, 80); };
  }
  /** the lookup feed (dictionaries for a word, cross-references…) as a page */
  function feedPage(title) {
    const p = pushPage({ reopen: () => feedPage(title), title: title || 'Lookup' }); const back = borrow($('#libFeed'), p.body);
    stack[stack.length - 1].o.onClose = back; return p;
  }

  /* ================================================================ Search */
  function engine() { const o = Object.assign({ defaultOr: false, whole: false, matchCase: false, matchDiac: false, regex: false, nearW: 30, nearV: 3, nearAcross: false, bibles: 'open', scope: 'all' }, state.settings.search || {});
    return { o, e: { defaultOr: o.defaultOr, wholeWords: o.whole, ignoreCase: !o.matchCase, ignoreDiacritics: !o.matchDiac, regex: o.regex, nearW: o.nearW, nearV: o.nearV, nearAcross: !!o.nearAcross, scope: o.scope, current: { b: state.ref.b, c: state.ref.c } } }; }
  function searchIds(o) { const open = state.settings.openBibles || []; if (o.bibles === 'first') return open.slice(0, 1); if (o.bibles === 'all') return state.modules.bibles.map(b => b.id); if (o.bibles === 'chosen' && (state.settings.searchBibleIds || []).length) return state.settings.searchBibleIds; return open; }
  const mark = (t, ms) => { let out = '', p = 0; for (const [s, e] of ms || []) { if (s < p) continue; out += esc(t.slice(p, s)) + '<mark>' + esc(t.slice(s, e)) + '</mark>'; p = e; } return out + esc(t.slice(p)); };
  function searchInto(box, o = {}) {
    const rs = o.restore || null;
    let mode = (rs && rs.mode) || o.mode || 'bible', scope = (rs && rs.scope) || (state.settings.search || {}).scope || 'all', last = (rs && rs.last) || null, lastB = (rs && rs.lastB) || null, filterB = (rs && rs.filterB) || null;
    box.innerHTML = `<label class="pfield">${ic('search', 18)}<input class="sq" type="search" placeholder="Words, a phrase, G25 or H7462" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
      <div class="pseg sg"><button type="button" data-m="bible">Bible</button><button type="button" data-m="books">Books</button></div>
      <div class="pchips scopes"></div><div class="sres"></div>`;
    const q = box.querySelector('.sq'), res = box.querySelector('.sres'), sc = box.querySelector('.scopes');
    const drawScopes = () => {
      if (mode === 'bible') sc.innerHTML = [['all', 'Whole Bible'], ['OT', 'OT'], ['NT', 'NT'], ['book', 'This book']].map(([k, l]) => `<button type="button" class="pchip${scope === k ? ' acc' : ''}" data-s="${k}">${l}</button>`).join('') + `<button type="button" class="pchip" data-opts>${ic('tune', 15)} More</button>`;
      else sc.innerHTML = `<button type="button" class="pchip acc">All books</button><button type="button" class="pchip" data-opts>${ic('tune', 15)} More</button>`;
      $$('[data-m]', box).forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    };
    let seq = 0;
    const run = async () => {
      const t = q.value.trim(); if (!t) { res.innerHTML = ''; return; } const my = ++seq, m0 = mode;
      res.innerHTML = '<p class="phint">Searching…</p>';
      if (mode === 'bible') {
        const { o: so, e } = engine(); e.scope = scope; const ids = o.only ? [o.only] : searchIds(so);
        try {
          const r = await api.search(ids, t, Object.assign(e, { limit: 3000 })); if (my !== seq || mode !== m0) return; last = r; filterB = null;
          const u = ud(); u.searchHistory = [t, ...(u.searchHistory || []).filter(x => x !== t)].slice(0, 50); api.setUserData('searchHistory', u.searchHistory);
          drawBible();
        } catch (err) { res.innerHTML = `<p class="phint">${esc(err.message)}</p>`; }
      } else {
        res.innerHTML = '<p class="phint bsprog">Searching the books… The first search reads every module and can take a while; the next ones are quick.</p>';
        try { const r = await api.bookSearchAll(t, { ids: [], whole: false, accents: false, regex: false }); if (!r || my !== seq || mode !== m0) return; lastB = r; drawBooks(); } catch (err) { res.innerHTML = `<p class="phint">${esc(err.message)}</p>`; }
      }
    };
    const drawBible = () => {
      const r = last; if (!r) return; const max = Math.max(1, ...r.books.map(b => b.n)); const top = r.books.slice().sort((a, z) => z.n - a.n)[0];
      const list = filterB ? r.results.filter(x => `${x.id}|${x.b}` === filterB) : r.results;
      res.innerHTML = r.total ? `<div class="bars">${r.books.map(b => `<button type="button" class="${filterB === b.id + '|' + b.b ? 'hi' : b === top ? 'top' : ''}" data-fb="${esc(b.id + '|' + b.b)}" style="height:${Math.max(4, Math.round(46 * b.n / max))}px" title="${esc(b.name)} ${b.n}" aria-label="${esc(b.name)}"></button>`).join('')}</div>
        <p class="pmeta">${r.total.toLocaleString()} verse${r.total === 1 ? '' : 's'} in ${r.books.length} book${r.books.length === 1 ? '' : 's'}${top ? ` · ${esc(top.name)} most` : ''}${filterB ? ` · <a data-all>show all</a>` : ''}${r.total > r.results.length ? ` · first ${r.results.length} listed` : ''}</p>
        <div class="pills"><button type="button" class="pill" data-tolist>${ic('study', 15)} Add to verse list</button><button type="button" class="pill" data-copyall>${ic('copy', 15)} Copy all</button></div>
        ${(() => { const multi = new Set(r.results.map(z => z.id)).size > 1; const idxOf = filterB ? new Map(r.results.map((z, k) => [z, k])) : null; return list.slice(0, 400).map((x, i) => `<button type="button" class="hit" data-i="${idxOf ? idxOf.get(x) : i}"><b>${esc(x.ref)}${multi ? ` <em>${esc(x.abbr)}</em>` : ''}</b><p>${mark(x.text, x.marks)}</p></button>`).join(''); })()}${list.length > 400 ? `<p class="phint">${list.length - 400} more — narrow the search to see them.</p>` : ''}`
        : '<p class="phint">Nothing found.</p>';
    };
    const drawBooks = () => { const r = lastB;
      res.innerHTML = r.total ? `<p class="pmeta">${r.total.toLocaleString()} topic${r.total === 1 ? '' : 's'} in ${r.results.length} book${r.results.length === 1 ? '' : 's'}${r.shown < r.total ? ` · first ${r.shown} shown` : ''}</p>${r.results.map(m => m.hits.map(h => `<button type="button" class="hit" data-mod="${esc(m.id)}" data-tid="${esc(String(h.tid))}"><b>${esc(m.title)} · ${esc(h.subject)}</b><p>${h.snippet}</p></button>`).join('')).join('')}` : '<p class="phint">Nothing found in your books.</p>'; };
    const openHitMenu = (ev, h) => {
      if (!last || !h || h.dataset.mod || !window.TimotheosStudy || !TimotheosStudy.openSearchVerseMenu) return;
      const x = last.results[+h.dataset.i];
      if (!x) return;
      if (ev.preventDefault) ev.preventDefault();
      const vis = filterB ? last.results.filter(z => `${z.id}|${z.b}` === filterB) : last.results;
      const allRefs = vis.map(z => ({ b: z.b, c: z.c, v: z.v, v2: z.v2 > z.v ? z.v2 : undefined }));
      TimotheosStudy.openSearchVerseMenu(ev, {
        b: x.b, c: x.c, v: x.v, v2: x.v2 || x.v, bibleId: x.id, abbr: x.abbr, label: x.ref, plainText: x.text,
        allRefs,
        copyAll: async () => {
          if (!vis.length) return;
          await api.copyText(vis.map(z => `${z.ref} ${z.text}`).join('\n'));
          flash(`${vis.length} verse${vis.length === 1 ? '' : 's'} copied`);
        },
        addAllToList: () => { if (allRefs.length) TimotheosStudy.addToList(allRefs); },
      });
    };
    let sLp = null, sHeld = false, sSx = 0, sSy = 0;
    res.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      const h = e.target.closest && e.target.closest('.hit[data-i]');
      if (!h || h.dataset.mod) return;
      sHeld = false;
      const t = e.touches[0]; sSx = t.clientX; sSy = t.clientY;
      clearTimeout(sLp);
      sLp = setTimeout(() => { sHeld = true; openHitMenu({ clientX: sSx, clientY: sSy, target: e.target }, h); }, 500);
    }, { passive: true });
    res.addEventListener('touchmove', e => {
      if (!sLp || !e.touches.length) return;
      const t = e.touches[0];
      if (Math.abs(t.clientX - sSx) > 10 || Math.abs(t.clientY - sSy) > 10) { clearTimeout(sLp); sLp = null; }
    }, { passive: true });
    res.addEventListener('touchend', e => {
      clearTimeout(sLp); sLp = null;
      if (sHeld) { e.preventDefault(); setTimeout(() => { sHeld = false; }, 400); }
    }, { passive: false });
    res.addEventListener('touchcancel', () => { clearTimeout(sLp); sLp = null; sHeld = false; }, { passive: true });
    res.addEventListener('contextmenu', e => {
      const h = e.target.closest && e.target.closest('.hit[data-i]');
      if (!h || h.dataset.mod) return;
      clearTimeout(sLp); sLp = null;
      if (sHeld) { e.preventDefault(); return; }
      openHitMenu(e, h);
    });
    box.addEventListener('click', e => {
      if (sHeld) { sHeld = false; e.preventDefault(); e.stopPropagation(); return; }
      const m = e.target.closest('[data-m]'); if (m) { mode = m.dataset.m; drawScopes(); if (mode === 'bible' && last) drawBible(); else if (mode === 'books' && lastB) drawBooks(); else run(); return; }
      const s = e.target.closest('[data-s]'); if (s) { scope = s.dataset.s; const so = Object.assign({}, state.settings.search || {}, { scope }); window.save ? save({ search: so }) : null; drawScopes(); run(); return; }
      if (e.target.closest('[data-opts]')) return searchOptions(mode, run);
      const fb = e.target.closest('[data-fb]'); if (fb) { filterB = filterB === fb.dataset.fb ? null : fb.dataset.fb; return drawBible(); }
      if (e.target.closest('[data-all]')) { filterB = null; return drawBible(); }
      if (e.target.closest('[data-tolist]') && last) return TimotheosStudy.addToList((filterB ? last.results.filter(x => `${x.id}|${x.b}` === filterB) : last.results).map(x => ({ b: x.b, c: x.c, v: x.v, v2: x.v2 > x.v ? x.v2 : undefined })));
      if (e.target.closest('[data-copyall]') && last) return api.copyText(last.results.map(x => `${x.ref} ${x.text}`).join('\n')).then(() => flash(`${last.results.length} verses copied`));
      const h = e.target.closest('.hit'); if (!h) return;
      if (h.dataset.mod) {
        const modId = h.dataset.mod;
        const tid = isNaN(+h.dataset.tid) ? h.dataset.tid : +h.dataset.tid;
        const words = lastB && lastB.words;
        openModule(modId, tid).then(() => {
          requestAnimationFrame(() => {
            try { if (words) TimotheosBookSearch.markIn($('#libBody'), words); } catch (x) { /* */ }
          });
        });
        return;
      }
      const x = last.results[+h.dataset.i];
      if (!x) return;
      const pgBody = box.closest('.pgbody');
      const snap = { mode, scope, q: q.value.trim(), last, lastB, filterB, scrollTop: pgBody ? pgBody.scrollTop : 0 };
      const backEntry = { t: 'search', reopen: () => search({ restore: snap }) };
      if (o.onGo) o.onGo();
      (async () => {
        try {
          const av = views()[state.active];
          if (x.id && av && av.bible !== x.id && typeof switchPaneBible === 'function') {
            await switchPaneBible(state.active, x.id);
          }
          await go({ b: x.b, c: x.c, v: x.v });
          navPush(backEntry);
          requestAnimationFrame(() => {
            const pv = document.querySelector(`.bv[data-i="${state.active}"] .pv[data-v="${x.v}"]`) || document.querySelector(`.bv .pv[data-v="${x.v}"]`);
            if (pv && pv.scrollIntoView) pv.scrollIntoView({ block: 'center', behavior: 'instant' });
          });
        } catch (_) {}
      })();
    });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); q.blur(); run(); } });
    drawScopes();
    if (rs) {
      q.value = rs.q || '';
      if (mode === 'bible' && last) drawBible();
      else if (mode === 'books' && lastB) drawBooks();
      if (rs.scrollTop) requestAnimationFrame(() => { const pgBody = box.closest('.pgbody'); if (pgBody) pgBody.scrollTop = rs.scrollTop; });
    } else if (o.q) { q.value = o.q; run(); }
    return { focus: () => q.focus(), run: t => { q.value = t; run(); } };
  }
  function searchOptions(mode, rerun) {
    if (mode === 'books') { const s = sheet('<p class="phint">The Books search looks in every dictionary, commentary and book. For whole words, accents, a regular expression or one module only, use the full Book search.</p><div class="pills"><button type="button" class="pill" data-full>' + ic('book', 16) + ' Full Book search</button></div>', { title: 'Book search options' }); s.querySelector('[data-full]').onclick = () => { closeSheet(); fullPanel('bsearch'); }; return; }
    const so = Object.assign({ defaultOr: false, whole: false, matchCase: false, matchDiac: false, regex: false, bibles: 'open' }, state.settings.search || {});
    const tg = (k, l) => `<button type="button" class="tgl${so[k] ? ' on' : ''}" data-k="${k}"><span>${l}</span></button>`;
    const s = sheet(`<div class="tgls">${tg('whole', 'Whole words')}${tg('matchCase', 'Match case')}${tg('matchDiac', 'Match accents')}${tg('regex', 'Regular expression')}${tg('defaultOr', 'Any word (OR)')}</div>
      <h4 class="sec">Search in</h4><div class="pseg">${[['open', 'Open Bibles'], ['first', 'First Bible'], ['all', 'All Bibles']].map(([k, l]) => `<button type="button" data-b="${k}" class="${so.bibles === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="pills"><button type="button" class="pill" data-full>${ic('search', 16)} Full Bible search (near, ranges, statistics)</button><button type="button" class="pill" data-hist>${ic('history', 16)} Earlier searches</button></div>`, { title: 'Search options' });
    s.onclick = e => {
      const t = e.target.closest('[data-k]'); if (t) { so[t.dataset.k] = !so[t.dataset.k]; t.classList.toggle('on'); save({ search: Object.assign({}, state.settings.search || {}, so) }); return; }
      const b = e.target.closest('[data-b]'); if (b) { so.bibles = b.dataset.b; $$('[data-b]', s).forEach(x => x.classList.toggle('on', x === b)); save({ search: Object.assign({}, state.settings.search || {}, so) }); return; }
      if (e.target.closest('[data-full]')) { closeSheet(); return fullPanel('search'); }
      if (e.target.closest('[data-hist]')) { const h = (ud().searchHistory || []).slice(0, 25); const s2 = sheet(h.length ? `<div class="rows">${h.map(x => `<button type="button" class="prr" data-q="${esc(x)}">${ic('history', 18)}<span>${esc(x)}</span></button>`).join('')}</div>` : '<p class="phint">No searches yet.</p>', { title: 'Earlier searches' }); s2.onclick = ev => { const q = ev.target.closest('[data-q]'); if (q) { closeSheet(); search({ q: q.dataset.q }); } }; }
    };
    sheetClose = rerun;
  }
  /** one of the old full panels (search with all its options, book search), as a page */
  function fullPanel(id, o = {}) {
    const el = { search: '#tab-search', bsearch: '#tab-search', cmt: '#tab-cmt', study: '#tab-study', tree: '#pane-tree', par: '#tab-par' }[id];
    const p = pushPage({ reopen: () => fullPanel(id, o), title: { search: 'Search', bsearch: 'Search', cmt: 'Commentary', study: 'My Study', tree: 'Bible Tree', par: 'Parallel Bibles' }[id] || '' , cls: 'fullpanel' });
    const back = borrow($(el), p.body); stack[stack.length - 1].o.onClose = back;
    const focus = o.focus !== false;
    try { if (id === 'search') window.TimotheosSearch.onOpen(focus, { mode: 'word', target: 'bibles' }); if (id === 'bsearch') window.TimotheosBookSearch.onOpen(focus); if (id === 'study') TimotheosStudy.onOpen(); if (id === 'cmt') TimotheosModules.updateCommentary(); if (id === 'par' && window.TimotheosParallel) setTimeout(() => TimotheosParallel.wake(), 60); } catch (e) { /* */ }
    return p;
  }
  function search(o = {}) {
    const isBooks = o.mode === 'books';
    const top = stack.length ? stack[stack.length - 1] : null;
    const already = top && top.el && top.el.querySelector('#tab-search');
    const p = already ? top : fullPanel(isBooks ? 'bsearch' : 'search', { focus: !o.q });
    try {
      if (isBooks) {
        if (already && window.TimotheosBookSearch) TimotheosBookSearch.onOpen(!o.q);
        if (o.q && window.TimotheosBookSearch && TimotheosBookSearch.run) TimotheosBookSearch.run(o.q);
      } else {
        if (already && window.TimotheosSearch) TimotheosSearch.onOpen(!o.q, { mode: 'word', target: 'bibles' });
        if (o.q && window.TimotheosSearch && TimotheosSearch.run) TimotheosSearch.run(o.q, o.bible || o.only || undefined);
      }
    } catch (e) { /* */ }
    return p;
  }
  window.addEventListener('timotheos-search-jump', ev => {
    if (!isSk() || !stack.length) return;
    const top = stack[stack.length - 1];
    if (top && top.el && top.el.classList.contains('fullpanel') && top.el.querySelector('#tab-search')) {
      clearPages();
      const d = ev && ev.detail;
      if (d && d.v) {
        requestAnimationFrame(() => {
          const pv = document.querySelector(`.bv[data-i="${state.active}"] .pv[data-v="${d.v}"]`) || document.querySelector(`.bv .pv[data-v="${d.v}"]`);
          if (pv && pv.scrollIntoView) pv.scrollIntoView({ block: 'center', behavior: 'instant' });
        });
      }
      setTimeout(() => navPush({ t: 'search', reopen: () => fullPanel('search') }), 20);
    }
  });

  /* ================================================================ Study */
  function counts() {
    const u = ud(); let hl = 0; for (const id in (u.highlights || {})) hl += Object.keys(u.highlights[id] || {}).length;
    const bm = Object.values(u.bookmarks || {}).filter(Boolean).length;
    return { notes: Object.keys(u.notes || {}).length, hl, bm, lists: Object.keys(u.lists || {}).length, plans: (u.plans || []).length };
  }
  async function studyInto(box) {
    const u = ud(); const c = counts(); const plans = u.plans || [];
    const p = plans.find(x => x.sessions.some(s => !s.done)); let today = '';
    if (p) { const s = p.sessions.find(x => !x.done); const done = p.sessions.filter(x => x.done).length; const pct = Math.round(100 * done / Math.max(1, p.sessions.length));
      today = `<button type="button" class="card2" data-plan><div class="k">Today · ${esc(p.name)}</div><h5>${esc((s.readings || []).map(r => passLabel(r)).join(' · '))}</h5><p>Reading ${p.sessions.indexOf(s) + 1} of ${p.sessions.length} · ${pct}% done</p><div class="progress"><i style="width:${pct}%"></i></div></button>`;
    } else today = `<button type="button" class="card2" data-newplan><div class="k">Daily reading</div><h5>Start a reading plan</h5><p>Through the Bible in a year, the New Testament, Psalms and Proverbs…</p></button>`;
    const notes = Object.entries(u.notes || {}).sort((a, z) => (z[1].t || 0) - (a[1].t || 0)).slice(0, 4);
    box.innerHTML = `${today}<div class="qgrid"><button type="button" class="q" data-s="notes">${ic('note', 22)}<div>Notes<small>${c.notes}</small></div></button><button type="button" class="q" data-s="hl">${ic('highlight', 22)}<div>Highlights<small>${c.hl}</small></div></button><button type="button" class="q" data-s="marks">${ic('bookmark', 22)}<div>Bookmarks<small>${c.bm}<span class="nophone"> · keys 1–0</span></small></div></button><button type="button" class="q" data-s="lists">${ic('study', 22)}<div>Verse lists<small>${c.lists}</small></div></button></div>
      <div class="pills"><button type="button" class="pill" data-s="plans">${ic('calendar', 16)} Reading plans (${c.plans})</button><button type="button" class="pill" data-dev>${ic('book', 16)} Devotionals today</button><button type="button" class="pill" data-bk="backupStudy">${ic('import', 16)} Back up my study</button><button type="button" class="pill" data-bk="restoreStudy">${ic('refresh', 16)} Restore</button></div>
      ${notes.length ? `<h4 class="sec">Recent notes</h4><div class="glist">${notes.map(([k, n]) => `<button type="button" class="prr" data-go="${k}">${ic('note', 18)}<span>${esc(rn(parseKey(k)))}</span><small>${esc((n.topic ? n.topic + (TimotheosStudy.noteSubs(n).length ? ': ' + TimotheosStudy.noteSubs(n).join(', ') : '') : text(n.html)).slice(0, 34))}</small></button>`).join('')}</div>` : ''}`;
    box.onclick = e => {
      const g = e.target.closest('[data-go]'); if (g) { clearPages(); return go(parseKey(g.dataset.go)); }
      if (e.target.closest('[data-newplan]')) return newPlanDialog();
      if (e.target.closest('[data-plan]')) return studySection('plans');
      if (e.target.closest('[data-dev]')) return devotionals();
      const bk = e.target.closest('[data-bk]'); if (bk) return runCommand(bk.dataset.bk);
      const s = e.target.closest('[data-s]'); if (s) return s.dataset.s === 'hl' ? highlightsPage() : studySection(s.dataset.s);
    };
  }
  function studySection(seg) {
    const p = pushPage({ reopen: () => studySection(seg), title: { notes: 'My notes', marks: 'Bookmarks', lists: 'Verse lists', plans: 'Reading plans' }[seg] || 'My Study', cls: 'fullpanel' });
    const back = borrow($('#studyBody'), p.body); stack[stack.length - 1].o.onClose = back;
    TimotheosStudy.study.seg = seg; TimotheosStudy.onOpen();
    return p;
  }
  async function highlightsPage() {
    const p = pushPage({ reopen: () => highlightsPage(), title: 'Highlights' }); const u = ud(); const rows = [];
    for (const id in (u.highlights || {})) for (const k in u.highlights[id]) rows.push({ id, k, r: parseKey(k), style: (u.highlights[id][k][0] || {}).style });
    const ord = r => { const i = (state.nav || []).findIndex(x => x.id === r.b); return (i < 0 ? 999 : i) * 1e6 + r.c * 1e3 + r.v; };
    rows.sort((a, z) => ord(a.r) - ord(z.r));
    p.body.innerHTML = rows.length ? `<div class="glist">${rows.map((x, i) => `<button type="button" class="prr hlrow" data-i="${i}"><i class="psw hl-${esc(x.style || 'yellow')}"></i><span>${esc(rn(x.r))} <em>${esc(bibleAbbr(x.id))}</em></span><small data-t="${i}"></small></button>`).join('')}</div>` : '<p class="phint">No highlights yet. Hold a verse (or tap it) and choose a colour.</p>';
    p.body.onclick = e => { const r = e.target.closest('[data-i]'); if (r) { clearPages(); go(rows[+r.dataset.i].r); } };
    rows.slice(0, 60).forEach((x, i) => TimotheosStudy.verseText(x.id, x.r.b, x.r.c, x.r.v).then(t => { const el = p.body.querySelector(`[data-t="${i}"]`); const s = t && (t.text || (t.vs && t.vs.map(z => z.text).join(' ')) || ''); if (el && s) el.textContent = s.slice(0, 40) + (s.length > 40 ? '…' : ''); }).catch(() => {}));
  }
  async function devotionals() {
    const d = new Date(); const dev = await api.devotionsToday(d.getMonth() + 1, d.getDate()).catch(() => []);
    const s = sheet(dev.length ? `<div class="rows">${dev.map(x => `<button type="button" class="prr" data-id="${esc(x.id)}" data-tid="${esc(String(x.topics[0].id))}">${ic('book', 18)}<span>${esc(x.title)}</span><small>${esc(x.topics[0].subject)}</small></button>`).join('')}</div>` : '<p class="phint">No devotional module has a reading for today. Import one (theWord .dev.twm) from More → Modules.</p>', { title: 'Devotionals today' });
    s.onclick = e => { const r = e.target.closest('[data-id]'); if (r) { closeSheet(); openModule(r.dataset.id, isNaN(+r.dataset.tid) ? r.dataset.tid : +r.dataset.tid); } };
  }
  function studyPage() { const p = pushPage({ reopen: () => studyPage(), title: 'Study', big: true }); const box = document.createElement('div'); p.body.appendChild(box); studyInto(box); return p; }

  /* ================================================================ Read aloud settings (the page of Clear Tabs, also used by the others) */
  async function readAloudInto(box) {
    const S = TimotheosSpeech; const c = S.cfg(); const all = await S.voices();
    const inf = bibleInfo(); const langs = [...new Set(['en', 'fil', S.langOf(inf.lang), ...Object.keys(c.voices || {})])];
    const vname = l => { const v = all.find(x => x.voiceURI === (c.voices || {})[l]); return v ? v.name : 'Automatic'; };
    const sl = (k, l, min, max, stp, val, fmt) => `<div class="sl"><span>${l}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${stp}" value="${val}"><em>${fmt(val)}</em></div>`;
    const pct = v => Math.round(v * 100) + '%', two = v => (+v).toFixed(2);
    const piperCat = (window.api && api.ttsPiperCatalog) ? await api.ttsPiperCatalog().catch(() => null) : null;
    const piperList = (piperCat && Array.isArray(piperCat.voices)) ? piperCat.voices : [];
    const piperBox = piperList.length ? `
      <h4 class="sec">Natural voices (Piper · ~21 MB offline)</h4>
      <div class="glist" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <select data-ppick style="flex:1;min-width:170px;padding:8px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--text)">
            ${piperList.map(v => `<option value="${esc(v.id)}">${esc(v.group)} · ${esc(v.name)}${v.installed ? ' ✓' : ''}</option>`).join('')}
          </select>
          <button type="button" class="pill gold" data-pinst>Download &amp; Use</button>
        </div>
        <div class="phint" data-pstat style="margin:0"></div>
      </div>` : '';
    box.innerHTML = `${S.have() ? '' : '<p class="phint">Reading aloud is not available on this device.</p>'}${piperBox}
      <div class="glist">${langs.map(l => `<button type="button" class="prr" data-l="${l}">${ic('speaker', 20)}<span>${esc(S.NAMES[l] || l)}</span><small>${esc(vname(l))} ${ic('chevR', 16)}</small></button>`).join('')}<button type="button" class="prr" data-addl>${ic('plus', 20)}<span>Another language</span><small>${ic('chevR', 16)}</small></button></div>
      <div class="glist">${sl('volume', 'Volume', 0, 1, 0.05, c.volume == null ? 1 : c.volume, pct)}${sl('pitch', 'Pitch', 0.5, 2, 0.05, c.pitch || 1, two)}${sl('rate', 'Tempo', 0.5, 2, 0.05, c.rate || 1, two)}</div>
      <h4 class="sec">When a chapter ends</h4><div class="pseg">${[['bible', 'Read on'], ['chapter', 'Repeat chapter'], ['range', 'Range']].map(([k, l]) => `<button type="button" data-mode="${k}" class="${c.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="rng${c.mode === 'range' ? '' : ' dim'}"><label class="pfield">${ic('book', 18)}<input data-r="from" placeholder="From, e.g. Ps 23:1" value="${esc(c.from ? rn(c.from) : '')}"></label><span>→</span><label class="pfield"><input data-r="to" placeholder="To, e.g. Ps 23:6" value="${esc(c.to ? rn(c.to) : '')}"></label></div>
      <div class="pills"><button type="button" class="pill gold" data-go>${ic('play', 16)} Read the chapter now</button><button type="button" class="pill" data-try>${ic('speaker', 16)} Try the voice</button></div>`;
    box.oninput = e => { const t = e.target.closest('[data-k]'); if (!t) return; S.setCfg(t.dataset.k, +t.value); t.nextElementSibling.textContent = t.dataset.k === 'volume' ? pct(+t.value) : two(+t.value); };
    box.onchange = async e => { const t = e.target.closest('[data-r]'); if (!t) return; const r = t.value.trim() ? await api.parseRef(t.value).catch(() => null) : null; if (t.value.trim() && !r) { flash('Not a reference: ' + t.value); return; } S.setCfg(t.dataset.r, r ? { b: r.b, c: r.c, v: r.v } : null); t.value = r ? rn(r) : ''; };
    if (window.api && api.onTtsProgress && !box._piperWired) {
      box._piperWired = true;
      api.onTtsProgress(p => {
        const st = box.querySelector('[data-pstat]');
        if (st && p && p.msg) st.textContent = p.msg;
      });
    }
    box.onclick = async e => {
      const pinst = e.target.closest('[data-pinst]');
      if (pinst && window.api && api.ttsInstallPiper) {
        const pick = box.querySelector('[data-ppick]');
        const st = box.querySelector('[data-pstat]');
        const id = pick && pick.value;
        if (!id) return;
        pinst.disabled = true;
        if (st) st.textContent = 'Starting download…';
        try {
          const r = await api.ttsInstallPiper(id);
          if (r && r.ok && r.voice) {
            if (S.clearVoiceCache) S.clearVoiceCache();
            const langKey = S.langOf(r.voice.lang) || 'en';
            const n = S.cfg(); n.voices = Object.assign({}, n.voices); n.voices[langKey] = r.voice.voiceURI; S.setCfg('voices', n.voices);
            flash('Natural voice ready: ' + r.voice.name);
            await readAloudInto(box);
          } else {
            if (st) st.textContent = (r && r.error) || 'Download failed';
            pinst.disabled = false;
          }
        } catch (err) {
          if (st) st.textContent = String(err && err.message || err);
          pinst.disabled = false;
        }
        return;
      }
      const m = e.target.closest('[data-mode]'); if (m) { S.setCfg('mode', m.dataset.mode); $$('[data-mode]', box).forEach(x => x.classList.toggle('on', x === m)); box.querySelector('.rng').classList.toggle('dim', m.dataset.mode !== 'range'); return; }
      const l = e.target.closest('[data-l]'); if (l) return voicePicker(l.dataset.l, all, () => readAloudInto(box));
      if (e.target.closest('[data-addl]')) { const s = sheet(`<div class="rows">${Object.entries(S.NAMES).filter(([k]) => !langs.includes(k)).map(([k, n]) => `<button type="button" class="prr" data-al="${k}"><span>${esc(n)}</span></button>`).join('')}</div>`, { title: 'Another language' }); s.onclick = ev => { const a = ev.target.closest('[data-al]'); if (!a) return; closeSheet(); voicePicker(a.dataset.al, all, () => readAloudInto(box)); }; return; }
      if (e.target.closest('[data-go]')) { clearPages(); closeSheet(); return S.speakView(state.active, null); }
      if (e.target.closest('[data-try]')) return S.sample(c.lang || S.langOf(inf.lang));
    };
  }
  function voicePicker(l, all, done) {
    const S = TimotheosSpeech; const c = S.cfg(); const same = all.filter(v => String(v.lang).toLowerCase().replace('_', '-').startsWith(l === 'fil' ? 'fil' : l) || (l === 'fil' && /^tl/i.test(v.lang)));
    const rest = all.filter(v => !same.includes(v));
    const row = v => `<button type="button" class="prr${(c.voices || {})[l] === v.voiceURI ? ' hl' : ''}" data-v="${esc(v.voiceURI)}"><span>${esc(v.name)}</span><small>${esc(v.lang)}</small></button>`;
    const s = sheet(`<div class="rows"><button type="button" class="prr${!(c.voices || {})[l] ? ' hl' : ''}" data-v=""><span>Automatic</span><small>${same.length ? 'the best voice for ' + esc(S.NAMES[l] || l) : 'no voice for this language'}</small></button>${same.map(row).join('')}</div>${rest.length ? `<h4 class="sec">Other languages</h4><div class="rows">${rest.slice(0, 60).map(row).join('')}</div>` : ''}`, { title: `Voice · ${esc(S.NAMES[l] || l)}`, cls: 'tall' });
    s.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; const n = S.cfg(); n.voices = Object.assign({}, n.voices); if (b.dataset.v) n.voices[l] = b.dataset.v; else delete n.voices[l]; S.setCfg('voices', n.voices); closeSheet(); S.sample(l); if (done) done(); };
  }
  function readAloudPage() { const p = pushPage({ reopen: () => readAloudPage(), title: 'Read aloud' }); const box = document.createElement('div'); p.body.appendChild(box); readAloudInto(box); return p; }

  /** Exit Timotheos, at the foot of the main menu of every phone screen */
  const exitButton = () => `<button type="button" class="pexit" data-exit><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 20.5H5.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2H9M15.5 16.5 20 12l-4.5-4.5M20 12H9"/></svg> Exit Timotheos</button>`;
  document.addEventListener('click', e => { if (!e.target.closest('[data-exit]')) return; closeSheet(); if (typeof runCommand === 'function') runCommand('quit'); });
  /* ================================================================ help, modules, options */
  function helpSheet() {
    const s = sheet(`<div class="rows"><button type="button" class="prr" data-c="guide">${ic('book', 20)}<span>User guide</span></button><button type="button" class="prr" data-c="tour">${ic('guide', 20)}<span>Start the tour</span><small>shows the main buttons, step by step</small></button><button type="button" class="prr" data-c="thankYou">${ic('star', 20)}<span>Say Thank You</span><small>share a short note with the developer</small></button><button type="button" class="prr" data-c="about">${ic('info', 20)}<span>About Timotheos</span></button><button type="button" class="prr" data-c="checkUpdates">${ic('refresh', 20)}<span>Check for updates</span><small>asks GitHub, only now</small></button><button type="button" class="prr" data-c="report">${ic('copy', 20)}<span>Copy problem report</span><small>to paste when you report a problem</small></button></div>`, { title: 'Help' });
    s.onclick = e => { const b = e.target.closest('[data-c]'); if (b) { closeSheet(); runCommand(b.dataset.c); } };
  }
  function modulesSheet() {
    const s = sheet(`<div class="rows"><button type="button" class="prr" data-c="import">${ic('import', 20)}<span>Import modules…</span><small>theWord, e-Sword</small></button><button type="button" class="prr" data-c="downloadModules">${ic('import', 20)}<span>Download modules…</span><small>eBible.org and other repositories</small></button><button type="button" class="prr" data-c="getModules">${ic('info', 20)}<span>Where to get modules</span><small>free sites, how to import</small></button><button type="button" class="prr nophone" data-c="addFolder">${ic('folder', 20)}<span>Add module folder…</span></button><button type="button" class="prr" data-c="rescan">${ic('refresh', 20)}<span>Rescan modules</span></button><button type="button" class="prr nophone" data-c="modulesFolder">${ic('folder', 20)}<span>Imported modules folder</span></button><button type="button" class="prr" data-c="newUserMod">${ic('plus', 20)}<span>New user module…</span></button><button type="button" class="prr" data-o="mods">${ic('layers', 20)}<span>Manage modules</span><small>show, hide, uninstall</small></button><button type="button" class="prr" data-c="exportTopics">${ic('import', 20)}<span>Export topics…</span></button></div>`, { title: 'Modules' });
    s.onclick = e => { const b = e.target.closest('[data-c],[data-o]'); if (!b) return; closeSheet(); if (b.dataset.o) TimotheosOptions.open(b.dataset.o); else runCommand(b.dataset.c); };
  }

  /* ================================================================ players */
  function ttsInfo() { const S = window.TimotheosSpeech; return S ? { busy: S.isSpeaking(), paused: S.isPaused(), label: S.label() } : { busy: false }; }
  function ttsProgress() { const sp = $('.bv .speaking'); if (!sp) return 0; const rows = $$('tr[data-v], .pv[data-v]', sp.closest('.bvtext')); const i = rows.indexOf(sp); return rows.length ? (i + 1) / rows.length : 0; }

  /* ================================================================ verse taps and holds in the Bible text (the screens decide what they do) */
  const H = { tap: null, hold: null, word: null };
  function wordOf(e) {
    const w = e.target.closest && e.target.closest('.word[data-strong], [data-strong], [data-morph]');
    const pt = { x: e.clientX, y: e.clientY };   // where the finger was: a note on this word is placed there
    if (w) { const sp = k => (w.dataset[k] || '').split(/\s+/).filter(Boolean); return { word: (w.textContent || '').trim(), strongs: sp('strong'), morphs: sp('morph'), lemma: w.dataset.lemma, el: w, pt }; }
    try { const t = TimotheosModules.wordAt(e); return t ? { word: t, strongs: [], morphs: [], pt } : null; } catch (x) { return null; }
  }
  function wire() {
    const wb = $('#workbench'); if (!wb) return;
    let t0 = null, lp = null, held = false, sx = 0, sy = 0;
    const inText = el => el && el.closest && el.closest('.bv .bvtext') && !el.closest('a, button, input, select, textarea, .menu, .xrs, sup.fn, sup.xref, .unote, .noteicon, .sk-ttl');
    wb.addEventListener('touchstart', e => {
      if (!root.classList.contains('sk') || e.touches.length !== 1 || root.classList.contains('sk-selecting')) return; held = false;
      const t = e.touches[0]; sx = t.clientX; sy = t.clientY; const tg = e.target;
      if (!inText(tg)) return; clearTimeout(lp);
      lp = setTimeout(() => { const x = verseOf(tg) || verseAt(sx, sy, tg); if (!x || !H.hold) return; held = true; const ev = { target: tg, clientX: sx, clientY: sy }; H.hold(x, wordOf(ev), { x: sx, y: sy }); }, 500);
    }, { passive: true });
    wb.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) clearTimeout(lp); }, { passive: true });
    wb.addEventListener('touchend', e => { clearTimeout(lp); if (held) { e.preventDefault(); setTimeout(() => { held = false; }, 400); } }, { passive: false });   // the click a hold leaves behind is swallowed; the flag must not outlive it, or the first tap in the verse sheet is lost
    // the old right-click menu is replaced by the screen's own (a mouse right-click, or a long press that the system turns into one)
    wb.addEventListener('contextmenu', e => {
      if (!root.classList.contains('sk')) return; if (!inText(e.target) && !e.target.closest('.bv [data-v]')) return;
      e.preventDefault(); e.stopPropagation(); clearTimeout(lp); if (held) return; held = !!e.isTrusted && 'ontouchstart' in window;
      const x = verseOf(e.target) || verseAt(e.clientX, e.clientY, e.target); if (x && H.hold) H.hold(x, wordOf(e), { x: e.clientX, y: e.clientY });
    }, true);
    document.addEventListener('click', e => {
      if (!root.classList.contains('sk')) return;
      if (held) { held = false; if (e.target.closest && e.target.closest('#workbench')) { e.preventDefault(); e.stopPropagation(); return; } }
      const tg = e.target; if (!tg.closest || !tg.closest('.bv .bvtext')) return;
      if (tg.closest('sup.fn, sup.xref')) { e.preventDefault(); e.stopPropagation(); noteHtml(tg.closest('sup')).then(h => sheet(`<div class="pcards"><article class="pcard">${h || '<p class="phint">Nothing to show.</p>'}</article></div>`, { title: tg.closest('sup.fn') ? 'Footnote' : 'Cross-reference' })); return; }
      if (tg.closest('.sk-aa')) { e.preventDefault(); e.stopPropagation(); formatFor(+tg.closest('.bv').dataset.i); return; }
      if (tg.closest('.sk-ttl')) { if (H.title && H.title(tg.closest('.sk-ttl'), tg)) return; if (H.tap) H.tap(null, null, e); return; }
      if (tg.closest('a, button, input, .xrs, .unote, .noteicon')) return;     // links, cross-reference lists, notes: as before
      if (root.classList.contains('sk-selecting') || String(window.getSelection()).trim()) return;
      const x = verseOf(tg) || verseAt(e.clientX, e.clientY, tg); if (!x) { if (H.tap) H.tap(null, null, e); return; }
      e.stopPropagation(); selectVerse(x.v, false);        // the old click would open the Library for a word: the screen decides instead
      if (H.tap) H.tap(x, wordOf(e), e);
    }, true);
    document.addEventListener('selectionchange', () => { if (root.classList.contains('sk-selecting') && !String(window.getSelection()).trim()) { /* still choosing */ } });
  }
  window.addEventListener('load', wire);
  /* ---------------- hold a word in a Library page, a commentary or a dictionary: Look up / Find / Copy ---------------- */
  function bookWordSheet(w, cw) {
    const s = sheet(`<div class="pills">${w && w.length > 1 ? `<button type="button" class="pill" data-a="lookup">${ic('lexicon', 16)} Look up “${esc(shortW(w))}”</button><button type="button" class="pill" data-a="find">${ic('search', 16)} Find “${esc(shortW(w))}” in this Bible</button>` : ''}<button type="button" class="pill" data-a="copyword">${ic('copy', 16)} Copy “${esc(shortW(cw))}”</button></div>`, { title: `“${esc(shortW(cw))}”` });
    s.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; closeSheet();
      if (a === 'lookup') setTimeout(() => wordSheet({ word: w, strongs: [], morphs: [] }), 60); else if (a === 'find') search({ q: w, only: (state.settings.openBibles || [])[0] });
      else api.copyText(cw, null).then(() => flash(`Copied “${shortW(cw)}”`)); });
  }
  (() => {
    let bt = null, bx = 0, by = 0;
    const inBook = el => el && el.closest && el.closest('.ppage .pgbody') && !el.closest('a, button, input, textarea, select, .bv, .pills');
    document.addEventListener('touchstart', e => {
      clearTimeout(bt); if (!root.classList.contains('sk') || e.touches.length !== 1 || !inBook(e.target)) return;
      const tg = e.target; bx = e.touches[0].clientX; by = e.touches[0].clientY;
      bt = setTimeout(() => {
        const st = String(window.getSelection ? window.getSelection() : '').replace(/\s+/g, ' ').trim(); let w = '';
        if (st && st.length <= 80 && !/\s/.test(st)) w = st; else { try { w = TimotheosModules.wordAt({ target: tg, clientX: bx, clientY: by }) || ''; } catch (x) { w = ''; } }
        w = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); const cw = (st && st.length <= 80 ? st : '') || w; if (cw) bookWordSheet(w, cw);
      }, 650);
    }, { capture: true, passive: true });
    document.addEventListener('touchmove', e => { const t = e.touches[0]; if (t && (Math.abs(t.clientX - bx) > 10 || Math.abs(t.clientY - by) > 10)) clearTimeout(bt); }, { capture: true, passive: true });
    document.addEventListener('touchend', () => clearTimeout(bt), { capture: true, passive: true });
    document.addEventListener('touchcancel', () => clearTimeout(bt), { capture: true, passive: true });
  })();
  // the bottom bar (tab bar, capsule, dock) goes away when the text is swiped or scrolled, and comes back with a tap on the page
  (() => {
    // (the time of the last change is kept: the text is resized then, and that must not count as scrolling)
    const off = on => { if (root.classList.contains('sk-baroff') !== on) { window.PUI_barAt = performance.now(); root.classList.toggle('sk-baroff', on); } };
    const inText = t => t && t.closest && t.closest('.bvtext');
    const lastY = new WeakMap(); let sx = null, sy = 0, moved = false;
    document.addEventListener('scroll', e => { const t = e.target; if (!root.classList.contains('sk') || !t.classList || !t.classList.contains('bvtext')) return;
      const y = t.scrollTop, y0 = lastY.get(t); lastY.set(t, y); if (y0 !== undefined && Math.abs(y - y0) > 6) off(true); }, { capture: true, passive: true });
    document.addEventListener('pointerdown', e => { if (!inText(e.target)) { sx = null; return; } sx = e.clientX; sy = e.clientY; moved = false; }, { capture: true, passive: true });
    document.addEventListener('pointermove', e => { if (sx === null || moved) return; if (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy) > 12) { moved = true; if (root.classList.contains('sk')) off(true); } }, { capture: true, passive: true });
    document.addEventListener('pointerup', e => { if (sx !== null && !moved && root.classList.contains('sk')) off(false); sx = null; }, { capture: true, passive: true });
    document.addEventListener('pointercancel', () => { sx = null; }, { capture: true, passive: true });
    window.PUI_bars = off;
    // Touch and hold anywhere brings the bars (dock, top buttons) back; a swipe up or down anywhere sends them away again.
    // A hold on a verse still opens that verse's tools, which cover the bars anyway.
    (() => {
      let hx = 0, hy = 0, ht = null, fired = false, safeB = 0;
      const syncSafeB = () => { safeB = parseFloat(getComputedStyle(root).getPropertyValue('--safe-b')) || 0; };
      syncSafeB(); window.addEventListener('resize', syncSafeB, { passive: true });
      const busy = () => root.classList.contains('pg-open') || root.classList.contains('sk-dlg') || root.classList.contains('sk-selecting') || !!document.getElementById('pSheet');
      const bars = on => { off(!on); if (window.SkinA && root.classList.contains('sk-a')) { try { window.SkinA.showChrome(on, on); } catch (x) {} } };
      document.addEventListener('touchstart', e => { clearTimeout(ht); fired = false; if (!root.classList.contains('sk') || e.touches.length !== 1 || busy() || (e.target && e.target.closest && e.target.closest('#pNavPill'))) return;
        hx = e.touches[0].clientX; hy = e.touches[0].clientY;
        ht = setTimeout(() => { if (busy()) return; fired = true; bars(true); }, 560); }, { capture: true, passive: true });
      document.addEventListener('touchmove', e => { const t = e.touches[0]; if (!t) return; const dx = t.clientX - hx, dy = t.clientY - hy;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearTimeout(ht);
        if (!fired && root.classList.contains('sk') && !busy() && hy < innerHeight - safeB - 64 && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.2) { bars(false); } }, { capture: true, passive: true });
      document.addEventListener('touchend', () => clearTimeout(ht), { capture: true, passive: true });
      document.addEventListener('touchcancel', () => clearTimeout(ht), { capture: true, passive: true });
    })();
    // Options, a question, module properties, the reading settings sheet, quick settings and the command bar have the screen:
    // no bottom bar over them. A page that opens (Library, Search…) shows the bar again.
    let was = false, pend = false;
    const over = () => {
      pend = false; if (!root.classList.contains('sk')) { root.classList.remove('sk-dlg'); return; }
      const dlg = ['modal', 'optionsDlg', 'propsDlg'].some(i => { const d = document.getElementById(i); return d && !d.classList.contains('hidden'); })
        || !!document.getElementById('pSheet');
      if (dlg && !was) off(false);
      was = dlg; root.classList.toggle('sk-dlg', dlg);
      if (root.classList.contains('pg-open')) off(false);
    };
    window.PUI_over = over;
    const later = () => { if (!pend) { pend = true; requestAnimationFrame(over); } };
    new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('load', () => { if (!root.classList.contains('mobile') && !root.classList.contains('sk')) return; new MutationObserver(later).observe(document.body, { childList: true }); const dObs = new MutationObserver(later); ['modal', 'optionsDlg', 'propsDlg'].forEach(i => { const d = document.getElementById(i); if (d) dObs.observe(d, { attributes: true, attributeFilter: ['class'] }); }); });
  })();
  /* ---- popups that the old screens open (view menus, the Bible list, dialogs, Study Desk's panels) can be dragged back too ---- */
  let lastTap = null;
  document.addEventListener('pointerdown', e => { lastTap = e.target; }, { capture: true, passive: true });
  // the bar a label sits in: the first fixed or sticky box around it (or the title over the text)
  function barOf(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.matches && n.matches('.sk-ttl, .pdiv, .pgbar')) return n;
      const cs = getComputedStyle(n); if ((cs.position === 'fixed' || cs.position === 'sticky') && n.getBoundingClientRect().height < innerHeight * 0.3) return n;
    }
    return null;
  }
  /* the Bible list opened from a Bible label at the top: it drops from the lower edge of that bar, next to the label */
  function dropFromBar(m, anchor) {
    if (!anchor || !anchor.isConnected || anchor.closest('.bvmenu, #pSheet, .ppage .pgbody')) return false;
    const ar = anchor.getBoundingClientRect(); if (!ar.width || ar.top > innerHeight * 0.6) return false;
    const bar = barOf(anchor); const top = Math.round(bar ? Math.min(bar.getBoundingClientRect().bottom, ar.bottom + 14) : ar.bottom + 6);
    if (innerHeight - top < 240) return false;
    const w = Math.min(innerWidth - 16, 380), cx = ar.left + ar.width / 2;
    m.classList.add('pdrop'); m.style.setProperty('--drop-top', top + 'px'); m.style.setProperty('--drop-left', Math.round(Math.max(8, Math.min(cx - w / 2, innerWidth - w - 8))) + 'px'); m.style.setProperty('--drop-w', w + 'px');
    m.style.setProperty('--drop-x', Math.round(Math.max(18, Math.min(w - 18, cx - Math.max(8, Math.min(cx - w / 2, innerWidth - w - 8))))) + 'px');
    return true;
  }
  function wireMenu(m) {
    if (m._pw) return; m._pw = 1;
    const up = m.classList.contains('biblemenu') && dropFromBar(m, lastTap);
    if (!m.querySelector(':scope > .pgrab')) m.insertAdjacentHTML(up ? 'beforeend' : 'afterbegin', '<div class="pgrab"></div>');
    const close = () => { m.remove(); };
    swipeAway(m, up ? 'up' : 'down', close, { reset: false });
    pushBack(() => { if (m.isConnected) m.remove(); }, 'menu');
    const gone = new MutationObserver(() => { if (!m.isConnected) { gone.disconnect(); dropBack('menu'); } }); gone.observe(document.body, { childList: true });
  }
  window.addEventListener('load', () => {
    if (!root.classList.contains('mobile') && !root.classList.contains('sk')) return;
    new MutationObserver(ms => { if (!root.classList.contains('sk')) return; for (const mu of ms) for (const n of mu.addedNodes) if (n.nodeType === 1 && n.classList.contains('bvmenu')) wireMenu(n); }).observe(document.body, { childList: true });
    const dlgBox = id => document.querySelector(`#${id} > .box, #${id} > div, #${id} > section`);
    const shut = id => { const el = document.getElementById(id); if (!el || el.classList.contains('hidden')) return;
      const b = id === 'modal' ? [...el.querySelectorAll('#modalButtons button, .btns button, button')].reverse().find(x => /cancel|close|no\b/i.test(x.textContent)) : el.querySelector(id === 'optionsDlg' ? '#optClose, .optclose, [data-close]' : '#ppClose, [data-close]');
      if (b) b.click(); else el.classList.add('hidden'); };
    // a dialog in the middle (a question, Copy verses…) and the full-screen ones (Options, module properties): drag down to close
    const armDlg = id => { const el = document.getElementById(id); if (!el) return; const go = () => { if (!root.classList.contains('sk') || el.classList.contains('hidden')) return; const b = dlgBox(id); if (b) swipeAway(b, 'down', () => shut(id)); };
      new MutationObserver(go).observe(el, { attributes: true, attributeFilter: ['class'], childList: true }); go(); };
    ['modal', 'optionsDlg', 'propsDlg'].forEach(armDlg);
  });
  // the word pop-up has no edge: throw it off the screen (more than half of it outside) to close it
  window.PUI_wpOff = el => { const r = el.getBoundingClientRect(); const vis = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); return vis < r.width * r.height * 0.5; };
  // swiping up from the bottom edge brings the hidden bottom bar (tab bar, capsule, dock) back
  (() => {
    let y0 = null, x0 = 0, safeB2 = 0;
    const syncSafeB2 = () => { safeB2 = parseFloat(getComputedStyle(root).getPropertyValue('--safe-b')) || 0; };
    syncSafeB2(); window.addEventListener('resize', syncSafeB2, { passive: true });
    document.addEventListener('touchstart', e => { y0 = null; if (!root.classList.contains('sk') || e.touches.length !== 1) return; const t = e.touches[0]; if (t.clientY >= innerHeight - safeB2 - 64) { y0 = t.clientY; x0 = t.clientX; } }, { capture: true, passive: true });
    document.addEventListener('touchmove', e => { if (y0 == null) return; const t = e.touches[0]; if (y0 - t.clientY > 26 && Math.abs(t.clientX - x0) < y0 - t.clientY) { y0 = null; if (window.PUI_bars) window.PUI_bars(false); } }, { capture: true, passive: true });
    document.addEventListener('touchend', () => { y0 = null; }, { capture: true, passive: true });
  })();
  // swiping inward from the right edge of the Bible screen slides the last-read book (.gbk / module) right back open at its exact topic & scroll position
  (() => {
    let rx0 = null, ry0 = 0;
    document.addEventListener('touchstart', e => {
      rx0 = null;
      if (!root.classList.contains('sk') || e.touches.length !== 1 || !lastBook || !lastBook.id) return;
      if (stack.length || document.getElementById('pSheet') || root.classList.contains('sk-dlg') || root.classList.contains('sk-selecting')) return;
      const t = e.touches[0];
      if (t.clientX >= innerWidth - 44) { rx0 = t.clientX; ry0 = t.clientY; }
    }, { capture: true, passive: true });
    document.addEventListener('touchmove', e => {
      if (rx0 == null) return;
      const t = e.touches[0];
      const dx = t.clientX - rx0, dy = t.clientY - ry0;
      if (dx < -38 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        rx0 = null;
        openLastBook();
      } else if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx)) {
        rx0 = null;
      }
    }, { capture: true, passive: true });
    document.addEventListener('touchend', () => { rx0 = null; }, { capture: true, passive: true });
    document.addEventListener('touchcancel', () => { rx0 = null; }, { capture: true, passive: true });
  })();
  // the old dialogs (Options, a question, module properties) close with Back too
  window.addEventListener('load', () => {
    // while one of them is open, the screen's own bars (tab bar, capsule, dock, players) are hidden: the dialog has the whole screen
    const dlgMark = () => { if (window.PUI_over) window.PUI_over(); };
    const watch = (id, close) => { const el = document.getElementById(id); if (!el) return; let open = !el.classList.contains('hidden');
      new MutationObserver(() => { const now = !el.classList.contains('hidden'); if (now === open) return; open = now; if (now) pushBack(() => close(el), 'dlg:' + id); else dropBack('dlg:' + id); dlgMark(); }).observe(el, { attributes: true, attributeFilter: ['class'] }); };
    watch('modal', el => { const b = [...el.querySelectorAll('#modalButtons button, .btns button, button')].reverse().find(x => /cancel|close|no\b/i.test(x.textContent)); if (b) b.click(); else el.classList.add('hidden'); });
    watch('optionsDlg', el => { const b = el.querySelector('#optClose, .optclose, [data-close]'); if (b) b.click(); else el.classList.add('hidden'); });
    watch('propsDlg', el => { const b = el.querySelector('#ppClose, [data-close]'); if (b) b.click(); else el.classList.add('hidden'); });
  });
  // the progress of a Book search ("Searching Matthew Henry (3 of 24)…") shows wherever one is waiting
  window.addEventListener('load', () => { try { api.onBookSearchProgress(t => $$('.bsprog').forEach(e => { e.textContent = t; })); } catch (e) { /* none */ } });

  /* ---- two Bibles on screen (Parallel): the top and the bottom pane each have their own Bible and place ---- */
  const gIdx = id => { const m = /^bv(\d+)$/.exec(id || ''); return m ? +m[1] : null; };
  const shortBibleCode = (raw, id) => {
    const s = String(raw || '').trim();
    if (s && s.length <= 14) return s;
    const stem = String(id || '').replace(/^\w+:/, '').replace(/\.[^.]+$/, '').trim();
    if (stem && stem.length >= 2 && stem.length <= 14) return stem === stem.toLowerCase() ? stem.toUpperCase() : stem;
    if (!s) return stem ? stem.slice(0, 12) : 'Bible';
    const clean = s.replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}+\s-]/gu, ' ').trim();
    if (clean && clean.length <= 14) return clean;
    const parts = clean.split(/[\s-]+/).filter(Boolean);
    if (parts.length >= 2) {
      const skip = new Set(['of', 'the', 'and', 'in', 'to', 'for', 'with', 'a', 'an', 'ng', 'sa', 'na', 'at']);
      const sig = parts.filter((w, idx) => idx === 0 || !skip.has(w.toLowerCase()));
      const ac = (sig.length >= 2 ? sig : parts).map(w => w[0]).join('').toUpperCase();
      return (ac + (/\+/.test(s) && !ac.includes('+') ? '+' : '')).slice(0, 10);
    }
    return clean.slice(0, 12) + (/\+$/.test(s) && !/\+$/.test(clean.slice(0, 12)) ? '+' : '');
  };
  const par = {
    on: () => !!(window.TimotheosPhone && TimotheosPhone.splitId()),
    top: () => { if (!par.on()) return state.active; const i = gIdx(TimotheosPhone.current()); return i == null ? state.active : i; },
    bot: () => (par.on() ? gIdx(TimotheosPhone.splitId()) : null),
    ref: i => { try { return views()[i] ? refOfView(i) : state.ref; } catch (e) { return state.ref; } },
    abbr: i => { try { return (views()[i] && viewName(i)) || bibleAbbr() || 'Bible'; } catch (e) { return 'Bible'; } },
    shortAbbr: i => {
      try {
        const v = views()[i];
        if (v && v.label) return v.label;
        const id = (v && v.bible) || activeBible();
        const mod = (state.modules && state.modules.bibles || []).find(b => b.id === id);
        const raw = bibleAbbr(id) || (mod && mod.abbr) || '';
        return shortBibleCode(raw, id);
      } catch (e) { return 'Bible'; }
    },
    label: i => { const r = par.ref(i), k0 = bookOf(r.b); if (!k0) return ''; const id = (views()[i] || {}).bible; const k = (typeof navName === 'function' && navName(k0, id)) || k0; const cl = typeof chapLabel === 'function' ? chapLabel(k0.id, r.c) : r.c; return `${k.name} ${cl}`; },
    linked: i => { const v = views()[i]; return !v || v.linked !== false; },
    // the pane a selector belongs to becomes the one that moves and changes Bible
    focus: i => { if (par.on() && i != null && i !== state.active && views()[i] && window.setActiveView) setActiveView(i); }
  };

  /* the place labels show the whole book name: a name too long for its space gets a smaller font (down to a floor), never cut */
  // [what to fit, smallest size, the bar that can put the Bible's name above the book's (Options → Skin → Long book names)]
  const FIT = [['.a-chrome .lab span', 11.5], ['.pdiv .pd-ref span', 13]];
  function fitLabels() {
    const stackOk = (typeof state !== 'undefined' && state.settings ? state.settings.stackName : undefined) !== false;
    const fit = (e, min) => {
      e.style.fontSize = '';
      for (let k = 0; k < 3 && e.scrollWidth > e.clientWidth + 1; k++) {
        const now = parseFloat(getComputedStyle(e).fontSize); const nx = Math.max(min, Math.floor(now * e.clientWidth / e.scrollWidth * 10) / 10 - .2);
        if (nx >= now) break; e.style.fontSize = nx + 'px';
      }
    };
    for (const [s, min, bar] of FIT) document.querySelectorAll(s).forEach(e => {
      e.style.fontSize = ''; e.classList.remove('wrap2'); const box = bar ? e.closest(bar) : null; if (box) box.classList.remove('stack');
      if (!e.getClientRects().length) return;
      fit(e, min);
      if (box && stackOk && e.scrollWidth > e.clientWidth + 1) { box.classList.add('stack'); fit(e, min); }          // still too long: the Bible's name goes above
    });
    // keep the abbreviated Bible keycap always visible inside the Watchmaker picker
    document.querySelectorAll('.a-chrome .lab em').forEach(em => { em.style.display = ''; });
  }
  window.addEventListener('resize', () => requestAnimationFrame(fitLabels));
  window.PUI = { fitLabels, placeNavPill: placePill, par, pushBack, dropBack, $, $$, ic, esc, flash, rn, bookOf, chapterTitle, bibleAbbr, activeBible, sheet, closeSheet, pushPage, popPage, clearPages, pageCount, borrow, decorate, decorateAll, verseOf, markVerse,
    act, HL, lastColor, setLastColor, verseSheet, formatFor, commentaryCards, commentarySheet, dictCards, wordSheet, wordPop, wordPopClose, xrefList, xrefSheet, compareSheet, bookmarkSheet,
    goSheetGrid, goSheetList, chooseBible, viewAction, readingSheet, libraryInto, library, openModule, feedPage, searchInto, search, fullPanel, studyInto, studySection,
    highlightsPage, devotionals, studyPage, readAloudInto, readAloudPage, readHere, helpSheet, modulesSheet, exitButton, captureBookReturn, pushBookReturn, ttsInfo, ttsProgress, H, wordOf, recents, counts, debounce, text, swipeAway };
})();
