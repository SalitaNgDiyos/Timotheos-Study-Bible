/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '../..');
const ca = require(path.join(ROOT, 'app/renderer/coloradjust.js'));
const { rtfToHtml } = require(path.join(ROOT, 'app/lib/rtf.js'));
const { rvfToHtml } = require(path.join(ROOT, 'app/lib/rvf.js'));
const bookmodSrc = fs.readFileSync(path.join(ROOT, 'app/lib/bookmod.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'app/renderer/index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'app/renderer/style.css'), 'utf8');

let ok = 0;
function check(cond, msg) {
  assert(cond, msg);
  ok++;
  console.log('ok - ' + msg);
}

// 1. Dark-theme lifting of dark inline colors (navy, maroon, darkgreen, black)
for (const darkCol of ['#000080', '#800000', '#006400', 'navy', '#111111']) {
  const adj = ca.adjustColorForTheme(darkCol, true, '#1d1f23');
  const bg = ca.parseCssColor('#1d1f23');
  const fg = ca.parseCssColor(adj);
  check(!!(fg && ca.contrastRatio(fg, bg) >= 4.5), `dark theme lifts ${darkCol} -> ${adj} (>= 4.5 contrast)`);
}

// 2. Hue preservation on dark theme (#000080 stays blue-dominant, #800000 stays red-dominant)
const blueAdj = ca.parseCssColor(ca.adjustColorForTheme('#000080', true, '#1d1f23'));
check(blueAdj.b > blueAdj.r && blueAdj.b > blueAdj.g, 'adjusted navy keeps blue-dominant hue');
const redAdj = ca.parseCssColor(ca.adjustColorForTheme('#800000', true, '#1d1f23'));
check(redAdj.r > redAdj.g && redAdj.r > redAdj.b, 'adjusted maroon keeps red-dominant hue');

// 3. Light-theme darkening of overly pale colors
for (const pale of ['#ffff00', '#ccffff', '#eeeeee']) {
  const adj = ca.adjustColorForTheme(pale, false, '#faf8f4');
  const bg = ca.parseCssColor('#faf8f4');
  const fg = ca.parseCssColor(adj);
  check(!!(fg && ca.contrastRatio(fg, bg) >= 4.5), `light theme darkens ${pale} -> ${adj} (>= 4.5 contrast)`);
}

// 4. RTF font classification via build.greek.font and build.hebrew.font
const sampleRtf = '{\\rtf1\\ansi{\\fonttbl{\\f0\\fswiss Segoe UI;}{\\f1\\fnil MyGreekFont;}{\\f2\\fnil MyHebrewFont;}}\\f0 Text \\f1 logos \\f2 dabar}';
const rtfHtml = rtfToHtml(sampleRtf, { greekFont: 'mygreekfont', hebrewFont: 'myhebrewfont' });
check(/class="greek mod-greek"[^>]*>\s*logos\s*</.test(rtfHtml), 'rtfToHtml tags build.greek.font runs with .greek.mod-greek');
check(/class="hebrew mod-hebrew"[^>]*dir="rtl"[^>]*>\s*dabar\s*</.test(rtfHtml), 'rtfToHtml tags build.hebrew.font runs with .hebrew.mod-hebrew');

// 5. bookmod config reads build.greek.font and build.hebrew.font, and Options UI exposes pickers + auto-adjust
check(/cfg\['build\.greek\.font'\]/.test(bookmodSrc) && /cfg\['build\.hebrew\.font'\]/.test(bookmodSrc),
  'bookmod.js reads build.greek.font and build.hebrew.font from .twm config');
check(typeof rvfToHtml === 'function' && /modGreek|colModGreek/.test(html) && /colModHebrew/.test(html) && /optAutoModColor/.test(html),
  'Options UI includes Module Greek, Module Hebrew color pickers, and auto contrast toggle');
check(/data-mod-greek-color="1"/.test(css) && /data-mod-hebrew-color="1"/.test(css),
  'style.css applies --mod-greek-color and --mod-hebrew-color overrides');

console.log(`color_adjust: ${ok} ok, 0 failed`);
