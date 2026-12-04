/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
const canon = require('../../app/lib/canon');
const search = require('../../app/lib/search');

let ok = 0, bad = 0;
const T = (c, m) => { if (c) ok++; else { bad++; console.error('FAIL:', m); } };

// Mock Bible containing 1 verse with "wisdom" in every book (1..87)
const allIds = canon.BOOKS.map(b => b[0]);
const mockMod = {
  id: 'tw:mock',
  abbr: 'MOCK',
  *allVerses() {
    for (const b of allIds) yield [b, 1, 1, 'wisdom'];
  },
};

const modes = ['1611', 'catholic', 'nets', 'rahlfs', 'orthodox'];
for (const mode of modes) {
  const rWis = search.run([{ id: 'tw:mock', abbr: 'MOCK', mod: mockMod }], 'wisdom', { scope: 'wisdom', mode });
  const wisIds = new Set(rWis.books.map(x => x.b));
  T(wisIds.has(18) && wisIds.has(19) && wisIds.has(20) && wisIds.has(21) && wisIds.has(22), `${mode}: Poetry & Wisdom includes Job, Ps, Prov, Eccl, Song`);
  T(wisIds.has(70) && wisIds.has(71), `${mode}: Poetry & Wisdom includes Wisdom of Solomon & Sirach`);

  const rHist = search.run([{ id: 'tw:mock', abbr: 'MOCK', mod: mockMod }], 'wisdom', { scope: 'history', mode });
  const histIds = new Set(rHist.books.map(x => x.b));
  T(histIds.has(6) && histIds.has(17) && histIds.has(67) && histIds.has(68) && histIds.has(77) && histIds.has(79) && histIds.has(84),
    `${mode}: History includes Josh-Esth plus Tob, Jdt, 1-4 Macc, 1 Esd`);

  const rMaj = search.run([{ id: 'tw:mock', abbr: 'MOCK', mod: mockMod }], 'wisdom', { scope: 'major', mode });
  const majIds = new Set(rMaj.books.map(x => x.b));
  T(majIds.has(23) && majIds.has(27) && majIds.has(72) && majIds.has(73) && majIds.has(75) && majIds.has(76),
    `${mode}: Major Prophets includes Isa-Dan plus Bar, EpJer, Sus, Bel`);

  const rAp = search.run([{ id: 'tw:mock', abbr: 'MOCK', mod: mockMod }], 'wisdom', { scope: 'AP', mode });
  const apIds = new Set(rAp.books.map(x => x.b));
  T(!apIds.has(87) && apIds.has(70) && apIds.has(71), `${mode}: Deuterocanonical scope excludes NT Laodiceans (87)`);
}

console.log(`search_scopes: ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
