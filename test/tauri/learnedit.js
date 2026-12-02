// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Add to My Topical Verses (right-click menu), editing My Topical Verses on its own page, and the My Study icon buttons.
(async () => {
const study = TimotheosStudy.study, saveUD = (k) => api.setUserData(k, study.ud[k]);
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const btn = l => [...document.querySelectorAll('#modalBtns button')].find(x => x.textContent === l);
try {
  await sl(1800);
  if (!study.ud) study.ud = await api.userData();
  study.ud.notes = { '1.1.1': { html: 'A plain note', t: 4 } };
  study.ud.topical = {
    '43.3.16': { topic: 'Salvation', subs: ['Grace › Free gift'], html: 'Freely given', t: 1, cite: { ref: 'John 3:16', bid: '', text: 'For God so loved', r: { b: 43, c: 3, v: 16 } } },
    '45.5.8': { topic: 'Salvation', subs: ['Grace'], html: 'While we were sinners', t: 2 },
    '49.2.8': { topic: 'Faith', subs: ['Gift'], html: 'By grace', t: 3 },
  };
  await saveUD('notes'); await saveUD('topical');
  await go({ b: 43, c: 3, v: 16 }); await sl(900);
  // 1. the right-click menu
  const vEl = $$('#workbench [data-v="16"]')[0] || $$('#workbench [data-v]')[0];
  const r0 = vEl.getBoundingClientRect();
  vEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r0.left + 30, clientY: r0.top + 6 })); await sl(300);
  const m = $('#ctxMenu'), top = m.querySelector('.msw > .msub');
  ok(!m.classList.contains('hidden') && top && /Add to My Topical Verses/.test(top.textContent), 'the menu has Add to My Topical Verses');
  top.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await sl(200);
  const fly = top.parentNode.querySelector('.mflyout');
  ok(getComputedStyle(fly).display === 'block', 'the topics open to the side');
  const names = [...fly.querySelectorAll(':scope > .msw > .msub')].map(b => b.textContent.replace('›', '').trim());
  ok(names.join('|') === 'Faith|Salvation', 'topics listed A to Z: ' + names);
  ok(fly.lastElementChild.dataset.a === 'mlnew' && /New topic/.test(fly.lastElementChild.textContent), 'New topic… is at the bottom');
  const sal = [...fly.querySelectorAll(':scope > .msw')].find(x => /Salvation/.test(x.textContent));
  sal.querySelector('.msub').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await sl(200);
  const sf = sal.querySelector(':scope > .mflyout'); const kids = [...sf.children].map(x => x.textContent.replace('›', '').trim());
  ok(/^Add here/.test(kids[0]) && /Add subtopic/.test(kids[kids.length - 1]) && kids.some(x => /^Grace/.test(x)), 'a topic lists Add here, its subtopics, Add subtopic…: ' + kids.join(' / '));
  const gr = [...sf.querySelectorAll(':scope > .msw')].find(x => /Grace/.test(x.querySelector('.msub').textContent));
  gr.querySelector('.msub').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await sl(200);
  const gf = gr.querySelector(':scope > .mflyout'); const gk = [...gf.children].map(x => x.textContent.replace('›', '').trim());
  ok(gk.some(x => /^Free gift/.test(x)), 'a subtopic shows the subtopics inside it: ' + gk.join(' / '));
  await new Promise(r => requestAnimationFrame(r)); window.__shot = true;
  // pick Add subtopic… under Grace
  [...gf.children].find(x => x.dataset && x.dataset.a === 'mlsub').click(); await sl(900);
  ok($('#nTopic') && $('#nTopic').value === 'Salvation' && $('#nSubs .nSubUnder').value === 'Grace' && $('#nSubs .nSub').value === '', 'Add subtopic…: topic Salvation, inside Grace, name empty');
  btn('Cancel').click(); await sl(300);
  // pick Add here on Free gift
  vEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r0.left + 30, clientY: r0.top + 6 })); await sl(300);
  const ml = $$('#ctxMenu button[data-a="mlpick"]').find(b => b.dataset.p === 'Grace › Free gift');
  ml.click(); await sl(900);
  ok($('#nTopic').value === 'Salvation' && $('#nSubs .nSubUnder').value === 'Grace' && $('#nSubs .nSub').value === 'Free gift', 'Add here: Salvation, Grace › Free gift filled in');
  btn('Cancel').click(); await sl(300);
  // New topic…
  vEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r0.left + 30, clientY: r0.top + 6 })); await sl(300);
  $$('#ctxMenu button[data-a="mlnew"]')[0].click(); await sl(900);
  ok($('#nTopic').value === '' && document.activeElement === $('#nTopic'), 'New topic…: an empty topic box with the cursor in it');
  btn('Cancel').click(); await sl(300);
  vEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r0.left + 30, clientY: r0.top + 6 })); await sl(300);
  ok(!$$('#ctxMenu .msub').some(b => /“.*” to My Topical Verses/.test(b.textContent)), 'the menu has no word item (Add “word” to My Topical Verses)');
  // a plain note: the note window opens from Add a note…, topic optional, and it stays in My Study
  const addNote = $$('#ctxMenu button[data-a="note"]')[0]; ok(!!addNote, 'the menu still has the plain note item: ' + (addNote && addNote.textContent));
  addNote.click(); await sl(900);
  ok(!!$('#nTopic') && /This note stays in/.test($('#modalBody').textContent), 'a plain note: its window says it stays in My Study');
  $('#noteEd').innerHTML = 'Just my thought'; btn('Save').click(); await sl(900);
  ok(!$('#modalBody') || !/Give the note a topic/.test(document.body.textContent) , 'a plain note saves without a topic');
  ok(study.ud.notes['43.3.16'] && /Just my thought/.test(study.ud.notes['43.3.16'].html) && !study.ud.notes['43.3.16'].topic, 'it was saved in My Study (notes), with no topic');
  ok(study.ud.topical['43.3.16'] && /Freely given/.test(study.ud.topical['43.3.16'].html), 'and My Topical Verses was not touched');
  // a topical verse needs a topic and a subtopic, and goes into its own store
  vEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r0.left + 30, clientY: r0.top + 6 })); await sl(300);
  $$('#ctxMenu button[data-a="mlnew"]')[0].click(); await sl(900);
  btn('Save').click(); await sl(600);
  ok(/Give the note a topic/.test($('#modalBody').textContent), 'a topical verse needs a topic');
  $('#nTopic').value = 'Hope'; $('#nTopic').dispatchEvent(new Event('input')); $('#nSubs .nSub').value = 'Patience'; $('#noteEd').innerHTML = 'Wait on the Lord'; btn('Save').click(); await sl(900);
  ok(study.ud.topical['43.3.16'] && study.ud.topical['43.3.16'].topic === 'Hope' && study.ud.topical['43.3.16'].subs[0] === 'Patience', 'it was saved in My Topical Verses: ' + JSON.stringify(study.ud.topical['43.3.16'] && study.ud.topical['43.3.16'].subs));
  ok(/Just my thought/.test(study.ud.notes['43.3.16'].html), 'and the plain note is still there');
  study.ud.topical['43.3.16'] = { topic: 'Salvation', subs: ['Grace › Free gift'], html: 'Freely given', t: 1, cite: { ref: 'John 3:16', bid: '', text: 'For God so loved', r: { b: 43, c: 3, v: 16 } } }; await saveUD('topical');
  // 2. My Topical Verses page
  await TimotheosModules.openBookModule('nb:My Topical Verses'); await sl(900);
  const nameClick = li => { const r = li.getBoundingClientRect(); li.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + 90, clientY: r.top + 5 })); };
  nameClick($$('#libTopics li').find(li => li.textContent.startsWith('Salvation'))); await sl(700);
  ok($$('#libBody button[data-nb="edit"]').length >= 2 && $$('#libBody button[data-nb="del"]').length >= 2 && $$('#libBody button[data-nb="rename"]').length >= 2, 'the page has Edit, Delete and Rename buttons');
  // rename Grace to Mercy
  $$('#libBody button[data-nb="rename"]').find(b => b.dataset.p === 'Grace').click(); await sl(500);
  $('#rnInput').value = 'Mercy'; btn('Rename').click(); await sl(900);
  ok(study.ud.topical['45.5.8'].subs[0] === 'Mercy' && study.ud.topical['43.3.16'].subs[0] === 'Mercy › Free gift', 'renaming Grace to Mercy renames it inside too: ' + JSON.stringify([study.ud.topical['45.5.8'].subs, study.ud.topical['43.3.16'].subs]));
  ok($$('#libTopics li').some(li => li.textContent.startsWith('Mercy')) && !$$('#libTopics li').some(li => li.textContent.startsWith('Grace')), 'the list was made again');
  // rename Mercy › Free gift to Mercy: merge is not it; rename topic Faith to Salvation merges two topics
  const rf = [...$$('#libTopics li')].find(li => li.textContent.startsWith('Faith')); nameClick(rf); await sl(700);
  $$('#libBody button[data-nb="rename"]').find(b => !b.dataset.p).click(); await sl(500);
  $('#rnInput').value = 'salvation'; btn('Rename').click(); await sl(900);
  ok(Object.values(study.ud.topical).every(n => n.topic === 'Salvation'), 'renaming a topic to an existing name merges the two');
  ok($$('#libTopics li').filter(li => li.classList.contains('parent') && +li.dataset.depth === 0).length === 1, 'one topic left in the list');
  // edit button opens the note window
  $$('#libBody button[data-nb="edit"]')[0].click(); await sl(900);
  ok(!!$('#nTopic') && $('#nTopic').value === 'Salvation', 'Edit opens the note window');
  btn('Cancel').click(); await sl(300);
  // delete
  const before = Object.keys(study.ud.topical).length;
  $$('#libBody button[data-nb="del"]')[0].click(); await sl(500);
  ok(/Delete this verse/.test($('#modalTitle').textContent), 'Delete asks first'); btn('Delete').click(); await sl(900);
  ok(Object.keys(study.ud.topical).length === before - 1, 'the verse is deleted from My Topical Verses');
  const shotIcons = async () => { TimotheosStudy.openStudy('lists'); await sl(900); };
  await shotIcons();
  const ibs = $$('#studyBody button.ib, #tab-study button.ib');
  ok(ibs.length >= 6 && ibs.every(b => b.querySelector('svg') && b.getAttribute('aria-label') && !b.textContent.trim()), 'My Study verse lists: icon buttons with names and no text: ' + ibs.length);
} catch (e) { ok(false, 'error ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
console.log('RESULT ' + out.join(' | '));
})();
