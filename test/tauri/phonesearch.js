// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Phone: Word Search with the Options panel open, then Find, shows a status line and results.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m);
const $ = s => document.querySelector(s);
try {
  await sl(1500); if (window.TimotheosSkins) { TimotheosSkins.apply('a'); await sl(1500); }
  ok(document.documentElement.classList.contains('sk') || document.documentElement.classList.contains('mobile'), 'phone layout: ' + document.documentElement.className);
  ok(!!(PUI.fullPanel), 'PUI.fullPanel exported'); PUI.fullPanel('search');
  await sl(600);
  $('#searchInput').value = 'Holy Spirit';
  $('#searchBibles').value = 'all'; $('#searchBibles').dispatchEvent(new Event('change'));
  $('#srchOptsToggle').click(); await sl(300);
  ok(!$('#srchOptsPane').classList.contains('hidden'), 'options open');
  const find = [...document.querySelectorAll('#searchForm button[type=submit]')].find(b => b.textContent.trim() === 'Find');
  const r = find.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  ok(top === find || find.contains(top), 'Find is the topmost thing where it is drawn: ' + (top && (top.id || top.className || top.tagName)));
  find.click();
  for (let i = 0; i < 40 && !/verse|Nothing|bad/.test($('#searchStatus').textContent + $('#searchStatus').innerHTML); i++) await sl(500);
  const so = $('#srchModeWord .searchout'), st = $('#searchStatus');
  ok(!$('#srchOptsPane').classList.contains('hidden') === false, 'options closed after Find');
  ok(!so.classList.contains('hidden') && so.getBoundingClientRect().height > 40, 'results area has room: ' + so.className + ' rect h=' + so.getBoundingClientRect().height);
  ok(st.textContent.length > 0, 'status line: "' + st.textContent + '" visible=' + (st.getBoundingClientRect().height > 0));
  ok($('#searchResults').children.length > 0 && $('#searchResults').getBoundingClientRect().height > 20, 'results listed and shown: ' + $('#searchResults').children.length + ' h=' + Math.round($('#searchResults').getBoundingClientRect().height));
  let n = so; const chain = []; while (n && n !== document.body) { const cs = getComputedStyle(n); chain.push((n.id || n.className.toString().slice(0,25)) + '[' + Math.round(n.getBoundingClientRect().height) + ' ' + cs.display + ' ' + cs.overflowY + ' flex:' + cs.flex + ' minh:' + cs.minHeight + ' h:' + cs.height + ']'); n = n.parentElement; }
  ok(true, 'chain ' + chain.join(' < '));
  const tab = $('#tab-search'); ok(!!tab, 'tab-search classes: ' + (tab && tab.className) + ' display=' + (tab && getComputedStyle(tab).display));
} catch (e) { ok(false, 'error ' + e.message + ' ' + e.stack); }
console.log('RESULT ' + out.join(' | '));
})();
