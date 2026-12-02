// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// The topic list as an outline (arrows, [counts], remembered branches) and notes with subtopics inside subtopics.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const btn = l => [...document.querySelectorAll('#modalBtns button')].find(x => x.textContent === l);
try {
  await sl(1500);
  // 1. notes: a subtopic inside another one
  await go({ b: 43, c: 3, v: 16 }); await sl(800);
  TimotheosStudy.editNote('43.3.16', undefined, 'topical'); await sl(900);
  $('#nTopic').value = 'Salvation'; $('#nTopic').dispatchEvent(new Event('input')); $('#nSubs .nSub').value = 'Grace'; $('#noteEd').innerHTML = 'Loved'; btn('Save').click(); await sl(900);
  TimotheosStudy.editNote('45.3.24', undefined, 'topical'); await sl(900);
  $('#nTopic').value = 'salvation'; $('#nTopic').dispatchEvent(new Event('input')); await sl(150);
  const sel = $('#nSubs .nSubUnder'); ok(!!sel && [...sel.options].some(o => o.value === 'Grace'), 'the list in front of a subtopic offers Grace: ' + (sel && [...sel.options].map(o => o.textContent)));
  sel.value = 'Grace'; sel.dispatchEvent(new Event('change')); $('#nSubs .nSub').value = 'free gift'; $('#noteEd').innerHTML = 'Freely'; btn('Save').click(); await sl(900);
  const n2 = study.ud.topical['45.3.24']; ok(n2 && n2.subs[0] === 'Grace › Free gift', 'saved as a path: ' + JSON.stringify(n2 && n2.subs));
  TimotheosStudy.editNote('45.3.24', undefined, 'topical'); await sl(900);
  ok($('#nSubs .nSubUnder').value === 'Grace' && $('#nSubs .nSub').value === 'Free gift', 'opening it again shows Inside: Grace and the name');
  btn('Cancel').click(); await sl(300);
  // 2. My Topical Verses in the Library: the outline
  await TimotheosModules.openBookModule('nb:My Topical Verses'); await sl(900);
  const top = $$('#libTopics li').find(li => li.textContent === 'Salvation');
  ok(top && top.classList.contains('parent') && top.dataset.n === '1' && $('#libTopics').classList.contains('outline'), 'a topic is a parent with [1] under it');
  const gr = $$('#libTopics li').find(li => li.textContent === 'Grace'), fg = $$('#libTopics li').find(li => li.textContent === 'Free gift');
  ok(gr && fg && +fg.dataset.depth === 2 && parseInt(fg.style.paddingLeft) > parseInt(gr.style.paddingLeft), 'Free gift sits inside Grace, indented further');
  // the arrow closes and opens
  const r = top.getBoundingClientRect(); const wasOpen = top.classList.contains('open');
  top.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + parseInt(top.style.paddingLeft) - 6, clientY: r.top + 5 })); await sl(200);
  ok(top.classList.contains('open') !== wasOpen, 'the arrow opens or closes the branch');
  if (top.classList.contains('open')) { top.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + parseInt(top.style.paddingLeft) - 6, clientY: r.top + 5 })); await sl(200); }
  ok(gr.hidden && fg.hidden, 'closed: what is inside is hidden');
  // the name opens the page and the branch
  top.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + parseInt(top.style.paddingLeft) + 20, clientY: r.top + 5 })); await sl(700);
  ok(top.classList.contains('open') && !gr.hidden && /Salvation/.test($('#libBody h4').textContent), 'the name opens the page and the branch');
  ok((state.settings.libOpen || {})['nb:My Topical Verses'].includes(top.dataset.tid), 'the open branch is remembered for this module');
  // opening a deep topic opens the branches above it
  const s = state.settings.libOpen; s['nb:My Topical Verses'] = []; TimotheosModules.lib.cur = null; await TimotheosModules.openBookModule('nb:My Topical Verses'); await sl(700);
  const fg2 = $$('#libTopics li').find(li => li.textContent === 'Free gift'); ok(fg2 && fg2.hidden, 'a fresh list starts closed');
  fg2.click(); await sl(700);
  ok(!fg2.hidden && fg2.classList.contains('cur') && $$('#libTopics li').find(li => li.textContent === 'Grace').classList.contains('open'), 'the current topic is shown with its branch opened above it');
  ok(/Freely/.test($('#libBody').textContent), 'the subtopic page shows its note');
  // flat lists stay plain
  renderTopicList([{ id: 1, pid: 0, subject: 'A' }, { id: 2, pid: 0, subject: 'B' }]);
  ok(!$('#libTopics').classList.contains('outline'), 'a list with no parents is a plain list');
  renderTopicList([{ id: 1, pid: 0, subject: 'A very very long title of a topic that will not fit in the narrow list on the left of the library at all ever' }]);
  ok(getComputedStyle($('#libTopics li')).textOverflow !== 'ellipsis' && $('#libTopics li').scrollWidth <= $('#libTopics li').offsetWidth + 1, 'long titles are not cut');
  // 3. My Study By topic outline
  study.ud.notes = JSON.parse(JSON.stringify(study.ud.topical));   // My Study lists plain notes
  study.seg = 'notes'; study.notesView = 'topic'; if (typeof renderStudy === 'function') renderStudy(); await sl(500);
  const det = $$('details.nout'); ok(det.length >= 3 && det.some(d => /Free gift/.test(d.querySelector('summary').textContent)), 'My notes By topic is an outline: ' + det.length);
} catch (e) { ok(false, 'error ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
console.log('RESULT ' + out.join(' | '));
})();
