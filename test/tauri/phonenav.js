// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Phone: "All chapters" opens the book's chapters; back and forward pill (screens and chapters); Exit in the reading menu.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
try {
  await sl(1500);
  document.documentElement.classList.add('mobile'); TimotheosSkins.apply('a'); await sl(1000);
  await go({ b: 43, c: 3, v: 1 }); await sl(1200);
  // 1. All chapters
  const all = $('.nextch [data-nc="all"]');
  ok(!!all, 'All chapters link at the foot');
  if (all) { all.click(); await sl(500); const h = $('#pSheet .ghead b'); ok(h && /3$/.test('') || (h && h.textContent.trim().length > 0 && $$('#pSheet .cgrid [data-c]').length > 5), 'opens the chapters of the book: ' + (h && h.textContent)); }
  $('#pSheet .pscrim') && $('#pSheet .pscrim').click(); await sl(500);
  // 3. back / forward
  const pill = $('#pNavPill'); ok(!!pill && pill.offsetWidth > 0, 'the back/forward pill shows');
  const pages = () => $$('#pHost .ppage:not(.out)').length;
  PUI.library(); await sl(700);
  ok(pages() === 1 && !pill.querySelector('[data-nav="-1"]').disabled, 'Library opened, ← is on');
  pill.querySelector('[data-nav="-1"]').click(); await sl(600);
  ok(pages() === 0, '← closes the Library');
  ok(!pill.querySelector('[data-nav="1"]').disabled, '→ is on');
  pill.querySelector('[data-nav="1"]').click(); await sl(800);
  ok(pages() === 1 && /Library/.test(($('#pHost .ppage:not(.out) .pgtitle') || {}).textContent || $('#pHost .ppage:not(.out)').textContent), '→ opens the Library again');
  pill.querySelector('[data-nav="-1"]').click(); await sl(600);
  await go({ b: 43, c: 5, v: 1 }); await sl(1000);
  ok(state.ref.c === 5, 'jumped to John 5');
  pill.querySelector('[data-nav="-1"]').click(); await sl(1200);
  ok(state.ref.c === 3, '← goes back to John 3: ' + state.ref.c);
  pill.querySelector('[data-nav="1"]').click(); await sl(1200);
  ok(state.ref.c === 5, '→ goes to John 5 again: ' + state.ref.c);
  // ten levels kept
  for (let c = 6; c <= 18; c++) { await go({ b: 43, c, v: 1 }); await sl(150); }
  let n = 0; while (!pill.querySelector('[data-nav="-1"]').disabled && n < 30) { pill.querySelector('[data-nav="-1"]').click(); n++; await sl(250); }
  ok(n === 10, 'ten steps back kept: ' + n);
  // the phone's own Back button (the web view's history)
  await go({ b: 43, c: 20, v: 1 }); await sl(800); await go({ b: 43, c: 21, v: 1 }); await sl(800);
  history.back(); await sl(1200);
  ok(state.ref.c === 20, "the phone's Back button goes back a chapter: " + state.ref.c);
  // hold and drag the pill to another place; it is remembered
  { const r0 = pill.getBoundingClientRect(), md = (t, x, y, el) => (el || pill).dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: x, clientY: y, button: 0 }));
    ok(innerHeight - r0.bottom >= 80, 'the pill sits higher, clear of the gesture bar: ' + Math.round(innerHeight - r0.bottom) + ' px from the foot');
    md('mousedown', r0.left + 20, r0.top + 20); await sl(500); md('mousemove', 260, 300, document); md('mousemove', 300, 220, document); md('mouseup', 300, 220, document); await sl(300);
    const r1 = pill.getBoundingClientRect(); ok(Math.abs(r1.top - (220 - 20)) < 4 && state.settings.navPillPos && state.settings.navPillPos.y > 0.2 && state.settings.navPillPos.y < 0.3, 'held and dragged up: top ' + Math.round(r1.top) + ', saved ' + JSON.stringify(state.settings.navPillPos));
    md('mousedown', r1.left + 20, r1.top + 20); await sl(100); md('mouseup', r1.left + 20, r1.top + 20, document); await sl(200); ok(Math.abs(pill.getBoundingClientRect().top - r1.top) < 2, 'a quick tap does not move it'); }
  // the Bible view under a see-through navigation bar (Android): the pill never goes over that bar
  { document.documentElement.style.setProperty('--nav-h', '48px'); document.documentElement.classList.add('tw-edge'); await sl(200);
    const md = (t, x, y, el) => (el || pill).dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: x, clientY: y, button: 0 }));
    const r0 = pill.getBoundingClientRect(); md('mousedown', r0.left + 20, r0.top + 20); await sl(500); md('mousemove', 200, innerHeight - 5, document); md('mouseup', 200, innerHeight - 5, document); await sl(200);
    const r1 = pill.getBoundingClientRect(); ok(r1.bottom <= innerHeight - 48, 'dragged to the very bottom it stops above the navigation bar: bottom ' + Math.round(r1.bottom) + ' of ' + innerHeight);
    document.documentElement.classList.remove('tw-edge'); }
  // Exit in the reading menu
  PUI.readingSheet(); await sl(500);
  ok(!$('#pSheet .pexit'), 'Exit is no longer in the reading menu');
  $('#pSheet .pscrim').click(); await sl(500);
  const mb = $('.a-chrome [data-a="more"]'); ok(!!mb, 'the main menu button'); if (mb) { mb.click(); await sl(700); }
  ok(!!$('#pSheet .pexit'), 'Exit Timotheos is in the main menu');
  if ($('#pSheet .pscrim')) $('#pSheet .pscrim').click(); await sl(600);
} catch (e) { ok(false, 'error ' + e.message); }
console.log('RESULT ' + out.join(' | '));
})();
