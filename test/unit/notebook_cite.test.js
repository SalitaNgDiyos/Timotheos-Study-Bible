// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// My Topical Verses shows each note's full citation, without the count line: node test/unit/notebook_cite.test.js
const nb = require('../../app/lib/notebook');
let ok = 0, bad = 0; const T = (c, m) => { if (c) ok++; else { bad++; console.log('✗', m); } };
const notes = {
  '67.1.13': { topic: 'NT Quotes from Apocrypha', subs: ['Wisdom of Solomon'], html: 'Sample this', t: 2, cite: { ref: 'Wisdom of Solomon 1:13', bid: 'tw:kjva', babbr: 'KJVA', text: 'For God made not death', r: { b: 67, c: 1, v: 13 } } },
  '67.1.12': { topic: 'NT Quotes from Apocrypha', subs: ['Wisdom of Solomon'], html: 'old note', t: 1 },
  '43.3.16~0-3~tw%3Aamb%2Ent': { topic: 'Words', subs: ['Love'], html: 'on a word', t: 3, word: 'For', wbid: 'tw:amb.nt' },
};
const g = nb.group(notes);
const ap = g.find(x => x.topic === 'NT Quotes from Apocrypha');
const h = nb.topicHtml(ap);
T(!/1 note|2 notes|subtopic:/.test(h), 'no count line');
T(/Tobit 1:13 \(KJVA\)/.test(h), 'full citation with the Bible: ' + h.slice(0, 200));
T(/<p class="nbcite">For God made not death<\/p>/.test(h), 'the verse text under it');
T(/data-cite="67.1.12"/.test(h), 'an older note asks the page for the verse');
const w = g.find(x => x.topic === 'Words');
T(w && w.items.length === 1 && /“For”/.test(nb.topicHtml(w)), 'a word note is in My Topical Verses with its word');
console.log(bad ? `notebook_cite: ${ok} ok, ${bad} failed` : `notebook_cite: ${ok} ok`); process.exit(bad ? 1 : 0);
