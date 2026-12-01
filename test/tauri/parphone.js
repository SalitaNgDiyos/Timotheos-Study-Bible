// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Parallel Bibles on the phone (design B) and pinch-to-zoom targets. Run with EXTRA=',"windowBounds":{"width":390,"height":820}'
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
try {
  await sl(1500);
  const ids = state.modules.bibles.map(b => b.id).slice(0, 2);
  state.settings.parSets = [{ id: 'p1', name: 'Favorite', bibles: ids, base: ids[0] }]; state.settings.parSetId = 'p1';
  save({ parFollow: false, parRef: { b: 43, c: 3, v: 16 }, parZoom: 1 });
  document.documentElement.classList.add('mobile');
  if (window.TimotheosSkins && TimotheosSkins.apply) { TimotheosSkins.apply('a'); await sl(800); }
  if (window.PUI && document.documentElement.classList.contains('sk')) PUI.fullPanel('par'); else TimotheosDock.show('par', { quiet: true });
  await sl(2000); await TimotheosParallel.render(true); await sl(800);
  ok(!!$('#tab-par .pphrow') && !$('#tab-par .parsteps'), 'phone bar drawn');
  const lab = () => ($('#tab-par .pphref') || {}).textContent || '';
  ok(/3:16/.test(lab()), 'shows ' + lab());
  const small = $$('#tab-par .parbar button').filter(b => b.offsetWidth && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => (b.getAttribute('aria-label') || b.textContent).trim() + ' ' + b.offsetWidth + 'x' + b.offsetHeight);
  ok(!small.length, 'every button at least 44 px: ' + (small.join('; ') || 'yes'));
  $('#tab-par [data-pn="nextChap"]').click(); await sl(900); ok(/ 4:1$/.test(lab()), 'next chapter: ' + lab());
  $('#tab-par [data-pn="nextVerse"]').click(); await sl(900); ok(/ 4:2$/.test(lab()), 'floating next verse: ' + lab());
  const vs = $('#tab-par .pphvs').getBoundingClientRect(); ok(vs.right <= innerWidth && vs.bottom <= innerHeight && vs.width >= 44, 'verse arrows at the foot, right: ' + Math.round(vs.left) + ',' + Math.round(vs.top));
  $('#tab-par [data-a="more"]').click(); await sl(300);
  ok(!!$('.parxmenu:not(.hidden) [data-a="stack"]'), 'Columns/Stacked are in More');
  $('.parxmenu [data-a="stack"]').click(); await sl(1200);
  if ($('.parxmenu:not(.hidden)')) { $('#tab-par [data-a="more"]').click(); await sl(300); }
  ok(state.settings.parLayout && Object.values(state.settings.parLayout).includes('stack'), 'Stacked chosen from More');
  const tx = $('#tab-par .parbody .pcell') || $('#tab-par .parbody');
  ok(TimotheosPinch.target(tx) === 'par', 'a pinch on the Parallel text zooms Parallel Bibles');
  TimotheosParallel.zoom(1, true); await sl(200); ok(+state.settings.parZoom === 1.1, 'zoom remembered: ' + state.settings.parZoom);
  save({ parZoom: 1 }); TimotheosParallel.zoom(0);
  document.documentElement.classList.add('sk'); const cb = $('#cmtBody'); ok(!cb || TimotheosPinch.target(cb) === 'mod', 'phone: a pinch on the commentary zooms it'); const sb = $('#studyBody'); ok(!sb || TimotheosPinch.target(sb) === 'mod', 'phone: a pinch on notes zooms them'); 
  save({ parLayout: { phone: 'stack', pc: 'stack' } }); await TimotheosParallel.render(true); await sl(800);
} catch (e) { ok(false, 'error ' + e.message); }
console.log('RESULT ' + out.join(' | '));
})();
