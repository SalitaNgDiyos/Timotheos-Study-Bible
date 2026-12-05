// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Note window: suggestions only on a match; full book names in the Verse section.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m), $ = s => document.querySelector(s);
const btn = l => [...document.querySelectorAll('#modalBtns button')].find(x => x.textContent === l);
try {
  await sl(1500); await go({ b: 43, c: 3, v: 16 }); await sl(1000);
  TimotheosStudy.editNote('43.3.16'); await sl(900);
  $('#nTopic').value = 'Alpha Topic'; $('#nTopic').dispatchEvent(new Event('input')); $('#nSubs .nSub').value = 'First'; $('#noteEd').innerHTML = 'x'; btn('Save').click(); await sl(900);
  TimotheosStudy.editNote('43.3.17'); await sl(900);
  const bk = state.nav.find(x => x.id === 43).name;
  ok($('#nCiteRef').value === bk + ' 3:17' && $('#nCiteHead').textContent.startsWith(bk + ' 3:17'), 'full book name: ' + $('#nCiteRef').value);
  const t = $('#nTopic'); t.focus();
  t.value = 'Zzqx'; t.dispatchEvent(new Event('input')); await sl(100); ok($('.nsug').classList.contains('hidden'), 'a new word gets no suggestions');
  t.value = 'alp'; t.dispatchEvent(new Event('input')); await sl(100); ok(!$('.nsug').classList.contains('hidden') && /Alpha Topic/.test($('.nsug').textContent), 'a match shows the saved topic');
  $('.nsug [data-v]').click(); await sl(100); ok(t.value === 'Alpha Topic' && $('.nsug').classList.contains('hidden'), 'picking it fills the box');
  t.value = ''; t.dispatchEvent(new Event('input')); await sl(100); ok($('.nsug').classList.contains('hidden'), 'an empty box shows no list');
  btn('Cancel').click(); await sl(300);
} catch (e) { ok(false, 'error ' + e.message); }
console.log('RESULT ' + out.join(' | '));
})();
