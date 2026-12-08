// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Clear Tabs and Study Desk were retired: only Quiet Reader (and the Tablet Workbench) remain; the one-time note shows once.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m);
const $ = s => document.querySelector(s);
try {
  await sl(1500);
  ok(!document.querySelector('script[src="skin-b.js"],script[src="skin-c.js"]') && !window.SkinB && !window.SkinC, 'skin-b.js and skin-c.js are gone (SkinB=' + typeof window.SkinB + ', SkinC=' + typeof window.SkinC + ')');
  ok(!!window.SkinA, 'Quiet Reader is there');
  TimotheosSkins.apply('b'); await sl(300); ok(!document.documentElement.classList.contains('sk-b') && !TimotheosSkins.current(), 'apply("b") is ignored (no such screen)');
  TimotheosSkins.apply('a'); await sl(1000); ok(TimotheosSkins.current() === 'a' && document.documentElement.classList.contains('sk-a'), 'Quiet Reader applies');
  TimotheosSkins.picker(true); await sl(400);
  const cards = [...document.querySelectorAll('#skPick .skp-card')].map(c => c.dataset.k);
  ok(cards.join(',') === 'a,tablet', 'Change screen offers only: ' + cards.join(', '));
  document.querySelector('#skPick .skp-x').click(); await sl(400);
  localStorage.setItem('tw.retiredNote', '1'); TimotheosSkins.retiredNote(); await sl(300);
  ok(!!$('#skNote') && /Clear Tabs and Study Desk were retired/.test($('#skNote').textContent) && /Change screen/.test($('#skNote').textContent), 'one-time note shows: ' + ($('#skNote') || {}).textContent);
  ok(localStorage.getItem('tw.retiredNote') === '0', 'and is marked as shown');
  $('#skNote .skn-ok').click(); await sl(200); ok(!$('#skNote'), 'OK closes it');
  TimotheosSkins.retiredNote(); await sl(200); ok(!$('#skNote'), 'it does not come again');
  // the Next chapter card is half the size
  const nc = $('.nextch .nc-card'); if (nc) { const r = nc.getBoundingClientRect(); ok(r.height < 60, 'Next chapter card height ' + Math.round(r.height) + 'px (was about 112)'); } else ok(true, 'no Next chapter card on this screen');
} catch (e) { ok(false, 'error ' + e.message); }
console.log('RESULT ' + out.join(' | '));
})();
