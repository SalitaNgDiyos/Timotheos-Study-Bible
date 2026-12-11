/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// node test/unit/booksearch.test.js — Book search query prefiltering, raw-text pre-check, and paged module scanning
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const booksearch = require('../../app/lib/booksearch');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

(async () => {
  // 1. compileQuery filter generation
  const q1 = booksearch.compileQuery('holy spirit');
  ok(q1.filter && typeof q1.filter.sqlFilter === 'function', 'ASCII AND query builds sqlFilter');
  const sf1 = q1.filter.sqlFilter('body', 'subj');
  ok(sf1.clause.includes('LIKE ?') && sf1.params.includes('%holy%') && sf1.params.includes('%spirit%'), 'AND query emits both LIKE clauses');
  ok(q1.filter.preFilter('The Holy Spirit dwells in us', 'Topic 1'), 'preFilter passes matching raw text');
  ok(!q1.filter.preFilter('The quick brown fox', 'Topic 2'), 'preFilter rejects non-matching raw ASCII text');
  ok(q1.filter.preFilter('{\\rtf1 Holy \\u955?}', 'Topic 3'), 'preFilter passes RTF with \\u escapes safely');
  ok(q1.filter.preFilter('Café &amp; spirit', 'Topic 4'), 'preFilter passes accented Latin safely');

  const qOr = booksearch.compileQuery('faith OR grace');
  const sfOr = qOr.filter.sqlFilter('body', null);
  ok(sfOr.clause.includes(' OR ') && sfOr.params.includes('%faith%') && sfOr.params.includes('%grace%'), 'OR query emits OR SQL clause');

  const qNot = booksearch.compileQuery('grace NOT law');
  ok(qNot.filter && qNot.filter.needles.includes('grace') && !qNot.filter.needles.includes('law'), 'NOT query only prefilters positive side');

  const qWild = booksearch.compileQuery('justif*');
  ok(qWild.filter && qWild.filter.needles[0] === 'justif', 'wildcard extracts longest literal stem');

  const qGreek = booksearch.compileQuery('λογος');
  ok(qGreek.filter === null, 'non-ASCII query skips SQL prefilter safely');

  const qRegex = booksearch.compileQuery('spir.*t', { regex: true });
  ok(qRegex.filter === null, 'regex query skips SQL prefilter safely');

  // 2. booksearch.run() with mock module verifying filter argument & curly-quote folding
  let sawFilter = false;
  const mockMod = {
    id: 'bm:mock', title: 'Mock', abbr: 'MCK', kind: 'book', locked: false,
    *texts(filter) {
      sawFilter = !!(filter && filter.sqlFilter);
      yield { id: 1, subject: 'Grace', text: '“Amazing grace” — saved by faith.' };
      yield { id: 2, subject: 'Law', text: 'Works of the law.' };
    },
  };
  const mockLib = { books: new Map([['bm:mock', { kind: 'book', file: 'mock.twm' }]]), openBook: async () => mockMod };
  const res = await booksearch.run(mockLib, 'grace');
  ok(sawFilter, 'run() passes filter to m.texts(filter)');
  ok(res.total === 1 && res.results[0].hits[0].tid === 1, 'run() matches curly-quoted English text');

  // 3. Full SQLite integration tests when node:sqlite is available (Node 22+ / Electron / CI)
  let DatabaseSync = null;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) { /* Node < 22 */ }
  if (DatabaseSync) {
    const bookmod = require('../../app/lib/bookmod');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-bs-'));

    // e-Sword dictionary (.dcti)
    const dctFile = path.join(dir, 'Dict.dcti');
    const d1 = new DatabaseSync(dctFile);
    d1.exec(`create table Details(Title text, Abbreviation text, Information text, Version int);
      create table Dictionary(Topic text, Definition text);
      insert into Details values('Test Dict','TD','info',1);
      insert into Dictionary values
        ('Grace','<p>Unmerited favor of God.</p>'),
        ('Cafe','<p>A coffee house called café.</p>'),
        ('Logos','<p>Greek \\u955?\\u959?\\u947?\\u959?\\u962? word.</p>'),
        ('Empty','<p>Nothing relevant here.</p>');`);
    d1.close();

    // theWord book (.gbk.twm)
    const twmFile = path.join(dir, 'Book.gbk.twm');
    const d2 = new DatabaseSync(twmFile);
    d2.exec(`create table config(name text, value text);
      create table topics(id integer primary key, pid integer default 0, subject text, rel_order integer);
      create table content(topic_id integer, data text, data2 blob);
      insert into config values('type','3'),('compressed','0'),('content.type','html'),('title','Test Book');
      insert into topics values(1,0,'Spirit',1),(2,0,'Other',2);
      insert into content values(1,'<p>The Holy Spirit guides believers.</p>',null),(2,'<p>Unrelated topic.</p>',null);`);
    d2.close();

    // MySword book (.bok.mybible)
    const myFile = path.join(dir, 'Book.bok.mybible');
    const d3 = new DatabaseSync(myFile);
    d3.exec(`create table Details(Title text, Abbreviation text);
      create table Book(Title text, Content text);
      insert into Details values('My Book','MB');
      insert into Book values('Faith','<p>Faith comes by hearing.</p>'),('Hope','<p>Anchor of the soul.</p>');`);
    d3.close();

    const m1 = await bookmod.open(dctFile);
    const m2 = await bookmod.open(twmFile);
    const m3 = await bookmod.open(myFile);
    const lib = {
      books: new Map([
        ['bm:Dict.dcti', { kind: 'dictionary', file: dctFile }],
        ['bm:Book.gbk.twm', { kind: 'book', file: twmFile }],
        ['bm:Book.bok.mybible', { kind: 'book', file: myFile }],
      ]),
      openBook: async id => (id === 'bm:Dict.dcti' ? m1 : id === 'bm:Book.gbk.twm' ? m2 : m3),
    };

    const r1 = await booksearch.run(lib, 'holy spirit');
    ok(r1.total === 1 && r1.results[0].id === 'bm:Book.gbk.twm', 'SQLite prefilter finds phrase across .twm');

    const r2 = await booksearch.run(lib, 'cafe');
    ok(r2.total === 1 && r2.results[0].hits[0].subject === 'Cafe', 'SQLite GLOB fallback finds accented café for ASCII query');

    const r3 = await booksearch.run(lib, 'faith OR unmerited');
    ok(r3.total === 2, 'SQLite OR prefilter finds hits across e-Sword and MySword');

    m1.close(); m2.close(); m3.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  console.log(`booksearch: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
