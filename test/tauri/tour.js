// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// The spotlight tour: starts by itself on a first start, every step finds its button (the hole is open so the real button can be tapped),
// Done / Skip / "Don't show tours again" work, the update tour (news) runs, and the Settings switch follows.
(async () => {
const sl = ms => new Promise(r => setTimeout(r, ms)), out = [], ok = (c, m) => out.push((c ? '✓ ' : '✗ ') + m);
const $ = s => document.querySelector(s), R = document.documentElement;
const PH = new URLSearchParams(location.search).get('ph') === '1' || innerWidth < 600;
try {
  await sl(1200); if (PH && window.TimotheosSkins) { TimotheosSkins.apply('a'); await sl(1500); }
  ok(PH === R.classList.contains('phone'), 'layout: ' + (PH ? 'phone' : 'desktop') + ' (' + R.className + ')');
  for (let i = 0; i < 80 && !TimotheosTour.active(); i++) await sl(500);
  ok(TimotheosTour.active(), 'the first tour starts by itself on a first start');
  ok(state.settings.tourIntro === true && !!state.settings.tourVer, 'start recorded: tourIntro=' + state.settings.tourIntro + ' tourVer=' + state.settings.tourVer);
  const walk = async label => {
    const seen = [];
    for (let k = 0; k < 20 && $('#twTour'); k++) {
      await sl(700);
      const t = $('#twTour .tt-h').textContent, n = $('#twTour .tt-n').textContent, hole = $('#twTour .tt-hole'), vis = hole.style.display === 'block';
      const b = $('#twTour .tt-bub').getBoundingClientRect(); const inside = b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
      let tap = '';
      if (vis) { const r = hole.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); tap = el && !el.closest('#twTour') ? 'tap passes' : 'BLOCKED(' + (el && (el.className || el.tagName)) + ')'; }
      seen.push({ t, n, vis, inside, tap });
      const nx = $('#twTour [data-t="next"]'); const last = nx.textContent === 'Done'; nx.click();
      if (last) break;
    }
    return seen;
  };
  let s = await walk('first');
  ok(s.length >= 8, 'first tour: ' + s.length + ' steps: ' + s.map(x => x.n + ' ' + x.t + (x.vis ? '' : ' (no glow)')).join(' / '));
  ok(s.filter(x => !x.vis).length <= 2, 'only the welcome and closing cards have no glow: ' + s.filter(x => !x.vis).map(x => x.t).join(', '));
  ok(s.every(x => x.inside), 'every bubble fits the screen' + s.filter(x => !x.inside).map(x => ' ✗' + x.t).join(''));
  ok(s.filter(x => x.vis).every(x => x.tap === 'tap passes'), 'the glowing button can be tapped (not covered): ' + s.filter(x => /BLOCKED/.test(x.tap)).map(x => x.t).join(', '));
  await sl(500); ok(!$('#twTour') && !TimotheosTour.active(), 'Done closes the tour');
  ok(!$('.tmdrop:not(.hidden)') && !$('#pSheet'), 'no menu or sheet left open');
  // the update tour
  TimotheosTour.start('news'); await sl(800);
  ok(TimotheosTour.active() && /What is new in/.test($('#twTour .tt-h').textContent), 'update tour starts: ' + ($('#twTour .tt-h') || {}).textContent);
  s = await walk('news');
  ok(s.length >= 4, 'update tour steps: ' + s.map(x => x.n + ' ' + x.t + (x.vis ? '' : ' (no glow)')).join(' / '));
  ok(s.filter(x => x.vis).every(x => x.tap === 'tap passes') && s.every(x => x.inside), 'update tour: glow tappable, bubbles fit');
  // Skip
  TimotheosTour.start('first'); await sl(700); $('#twTour [data-t="skip"]').click(); await sl(400);
  ok(!$('#twTour') && !state.settings.tourOff, 'Skip ends the tour now and keeps tours on');
  // Back
  TimotheosTour.start('first'); await sl(700); $('#twTour [data-t="next"]').click(); await sl(900); const t2 = $('#twTour .tt-h').textContent; $('#twTour [data-t="back"]').click(); await sl(900);
  ok($('#twTour .tt-h').textContent !== t2 && /Welcome/.test($('#twTour .tt-h').textContent), 'Back returns to the step before');
  $('#twTour [data-t="skip"]').click(); await sl(400);
  // Settings switch
  if (window.TimotheosOptions) { TimotheosOptions.open(); await sl(600); }
  TimotheosTour.wireSwitch(); const sw = $('#tourOn'); ok(!!sw && sw.checked, 'Settings switch exists and is on');
  // don't show again
  TimotheosTour.start('first'); await sl(700); $('#twTour [data-t="off"]').click(); await sl(500);
  ok(!$('#twTour') && state.settings.tourOff === true, 'Don\'t show tours again turns tours off');
  ok(sw && !sw.checked, 'the Settings switch follows (now off)');
  sw.checked = true; sw.dispatchEvent(new Event('change')); await sl(300); ok(state.settings.tourOff === false, 'the switch turns tours back on');
  // Help entries
  if (!PH) { ok(!!document.querySelector('.tmdrop [data-cmd="tour"]'), 'Help menu has Start the Tour'); }
  else { SkinA.more(); await sl(500); ok(![...document.querySelectorAll('#pSheet .pill')].every(p => !/Start the tour/.test(p.textContent)), 'More has Start the tour'); PUI.closeSheet(); }
} catch (e) { ok(false, 'error ' + e.message + ' ' + e.stack); }
console.log('RESULT ' + out.join(' | '));
})();
