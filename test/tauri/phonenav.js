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
  // Exit in the reading menu
  PUI.readingSheet(); await sl(500);
  ok(!!$('#pSheet .pexit'), 'Exit Timotheos at the foot of the reading menu');
  $('#pSheet .pscrim').click(); await sl(600);
} catch (e) { ok(false, 'error ' + e.message); }
console.log('RESULT ' + out.join(' | '));
})();
