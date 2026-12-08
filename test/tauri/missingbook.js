// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Switching to a Bible that lacks the book being read keeps you where you are, with a message (before: a silent jump to Genesis).
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m);
try {
  await sl(1800);
  const ids = state.modules.bibles.map(b => b.id), nt = ids.find(x => /amb\.nt/.test(x)), ot = ids.find(x => /lxx\.bblx/.test(x));
  ok(!!nt && !!ot, 'both test Bibles are there: ' + ids.join(','));
  await switchPaneBible(state.active, nt); await sl(500);
  await go({ b: 40, c: 5, v: 3 }); await sl(800);
  ok(state.ref.b === 40, 'reading Matthew 5:3 in the NT Bible');
  await switchPaneBible(state.active, ot); await sl(900);
  ok(views()[state.active].bible === nt, 'the view stays on the NT Bible (the other one has no Matthew)');
  ok(state.ref.b === 40 && state.ref.c === 5 && state.ref.v === 3, 'still at Matthew 5:3, not Genesis: ' + JSON.stringify(state.ref));
  ok(/has no/.test(document.body.textContent), 'a message says why');
  const full = ids.find(x => /wycliffe/.test(x)); await switchPaneBible(state.active, full); await sl(600);
  await go({ b: 1, c: 2, v: 22 }); await sl(800);
  await switchPaneBible(state.active, ot); await sl(900);
  ok(views()[state.active].bible === ot && state.ref.b === 1 && state.ref.c === 2 && state.ref.v === 22, 'a Bible that has the book opens at the same verse (Genesis 2:22)');
} catch (e) { ok(false, 'error ' + e.message); }
console.log('RESULT ' + out.join(' | '));
})();
