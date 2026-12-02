// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Notes: any characters in the Topic; the Verse section; only the mark in the text and a popup; a note on one word.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const save = () => { const b = [...document.querySelectorAll('#modalBtns button')].find(x => x.textContent === 'Save'); b.click(); };
try {
  await sl(1500);
  await go({ b: 43, c: 3, v: 16 }); await sl(1200);
  TimotheosStudy.editNote('43.3.16'); await sl(900);
  const t = $('#nTopic'); const long = 'NT Quotes from The Septuagint: Wisdom (Ch. 1–3), Part 1 & 2 / extra words here';
  t.value = long; t.dispatchEvent(new Event('input')); ok(t.value === long, 'the Topic box keeps every word and character');
  const sub = $('#nSubs .nSub'); sub.value = 'Love: of God (agape)'; sub.dispatchEvent(new Event('input'));
  ok(/3:16/.test($('#nCiteRef').value) && $('#nCiteText').value.length > 20, 'Verse section filled: ' + $('#nCiteHead').textContent + ' / ' + $('#nCiteText').value.slice(0, 40));
  const bid = $('#nCiteBible').value; ok(bid === ((views()[state.active] || {}).bible), 'the Bible in brackets is the active one: ' + bid);
  $('#nCiteRef').value = 'Juan 3:16-17'; $('#nCiteRef').dispatchEvent(new Event('change')); await sl(900);
  ok(/3:16-17/.test($('#nCiteRef').value) && /^16 .* 17 /.test($('#nCiteText').value), 'a range brings in both verses with numbers: ' + $('#nCiteText').value.slice(0, 50));
  $('#nCiteText').value = 'my own wording'; $('#noteEd').innerHTML = 'Peter quotes this'; save(); await sl(900);
  const n = state && TimotheosStudy && window.TimotheosStudy;
  const ud = await api.userData(); const note = (ud.notes || {})['43.3.16'];
  ok(note && note.topic === long && note.subs[0] === 'Love: of God (agape)', 'saved with all characters: ' + (note && note.topic));
  ok(note && note.cite && note.cite.text === 'my own wording' && /3:16-17/.test(note.cite.ref), 'the verse section is kept as typed');
  await sl(500);
  ok(!$('.bv .unote') && !!$('.bv .noteicon[data-note="43.3.16"]'), 'only the mark is in the text');
  $('.bv .noteicon[data-note="43.3.16"]').click(); await sl(600);
  const pp = $('#popup:not(.hidden) .notepop'); ok(!!pp && /Peter quotes this/.test(pp.textContent) && /my own wording/.test(pp.textContent), 'the mark opens a popup with the whole note');
  // reopen: the saved verse text stays; Refresh brings the Bible's words back
  ($('#popup [data-noteedit]') || {}).click && $('#popup [data-noteedit]').click(); await sl(900);
  ok($('#nCiteText') && $('#nCiteText').value === 'my own wording', 'reopening shows the saved verse text');
  $('#nCiteRefresh').click(); await sl(900); ok($('#nCiteText').value !== 'my own wording' && $('#nCiteText').value.length > 20, 'Refresh brings the verse back from the Bible');
  [...document.querySelectorAll('#modalBtns button')].find(x => x.textContent === 'Cancel').click(); await sl(400);
  // a word note
  const pv = $('.bv .pv[data-v="16"] [data-col], .bv [data-v="16"][data-col]') || $('.bv [data-v="16"]');
  const walker = document.createTreeWalker(pv, NodeFilter.SHOW_TEXT); let tn, target = null; while ((tn = walker.nextNode())) { if (tn.parentElement.closest('sup, .vnum, .noteicon')) continue; const m = /\p{L}{4,}/u.exec(tn.textContent); if (m) { target = { tn, i: m.index, w: m[0] }; break; } }
  const rg = document.createRange(); rg.setStart(target.tn, target.i + 1); rg.setEnd(target.tn, target.i + 2); const rc = rg.getBoundingClientRect();
  TimotheosStudy.noteOnWordAt(rc.left + 1, rc.top + rc.height / 2); await sl(900);
  ok(/My note on “/.test(($('#modalTitle') || $('#modal h3') || {}).textContent || $('#modal').textContent), 'word note window: ' + target.w);
  $('#nTopic').value = 'Words'; $('#nSubs .nSub').value = 'One word'; $('#noteEd').innerHTML = 'about this word'; save(); await sl(1200);
  const ud2 = await api.userData(); const wk = Object.keys(ud2.notes).find(k => k.includes('~'));
  ok(!!wk && ud2.notes[wk].word === target.w, 'saved as a note on the word: ' + wk);
  ok(!!$('.bv .wnoted') && $('.bv .wnoted').textContent === target.w && !!$('.bv .wnoteicon'), 'the word is underlined, with its mark');
} catch (e) { ok(false, 'error ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
console.log('RESULT ' + out.join(' | '));
})();
