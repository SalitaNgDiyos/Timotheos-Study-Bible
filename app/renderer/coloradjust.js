/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// Automatic dark/light contrast adjustment for inline module colors and Unicode Greek/Hebrew run tagging.
(function (root) {
  const NAMED = {
    black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], lime: [0, 255, 0], blue: [0, 0, 255],
    yellow: [255, 255, 0], cyan: [0, 255, 255], aqua: [0, 255, 255], magenta: [255, 0, 255], fuchsia: [255, 0, 255],
    silver: [192, 192, 192], gray: [128, 128, 128], grey: [128, 128, 128], maroon: [128, 0, 0], olive: [128, 128, 0],
    green: [0, 128, 0], purple: [128, 0, 128], teal: [0, 128, 128], navy: [0, 0, 128], darkblue: [0, 0, 139],
    darkbluegrey: [60, 70, 90], darkgreen: [0, 100, 0], darkred: [139, 0, 0], darkorange: [255, 140, 0],
    orange: [255, 165, 0], brown: [165, 42, 42], indigo: [75, 0, 130], crimson: [220, 20, 60],
    royalblue: [65, 105, 225], steelblue: [70, 130, 180], slateblue: [106, 90, 205],
  };

  function parseCssColor(str) {
    if (!str) return null;
    const s = String(str).trim().toLowerCase();
    if (!s || s === 'inherit' || s === 'initial' || s === 'currentcolor' || s === 'transparent' || s.startsWith('var(')) return null;
    if (NAMED[s]) return { r: NAMED[s][0], g: NAMED[s][1], b: NAMED[s][2], a: 1 };
    let m = /^#([0-9a-f]{3,4})$/i.exec(s);
    if (m) {
      const x = m[1];
      return {
        r: parseInt(x[0] + x[0], 16), g: parseInt(x[1] + x[1], 16), b: parseInt(x[2] + x[2], 16),
        a: x.length === 4 ? parseInt(x[3] + x[3], 16) / 255 : 1,
      };
    }
    m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
    if (m) {
      return {
        r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16),
        a: m[2] ? parseInt(m[2], 16) / 255 : 1,
      };
    }
    m = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,\/]\s*([\d.]+))?\s*\)$/i.exec(s);
    if (m) {
      return {
        r: Math.max(0, Math.min(255, Math.round(+m[1]))),
        g: Math.max(0, Math.min(255, Math.round(+m[2]))),
        b: Math.max(0, Math.min(255, Math.round(+m[3]))),
        a: m[4] != null ? Math.max(0, Math.min(1, +m[4])) : 1,
      };
    }
    return null;
  }

  function relLuma(c) {
    const ch = v => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function contrastRatio(c1, c2) {
    const l1 = relLuma(c1), l2 = relLuma(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return { h, s, l };
  }

  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return {
      r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, h) * 255),
      b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    };
  }

  function formatRgb(c, a) {
    if (a != null && a < 0.999) return `rgba(${c.r}, ${c.g}, ${c.b}, ${+a.toFixed(3)})`;
    return `#${[c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
  }

  /** Lift dark inline colors on dark themes (or darken overly light inline colors on light themes) while keeping hue. */
  function adjustColorForTheme(colorStr, isDark, bgColorStr, minRatio = 4.5) {
    const fg = parseCssColor(colorStr);
    if (!fg) return null;
    const bg = parseCssColor(bgColorStr) || (isDark ? { r: 29, g: 31, b: 35, a: 1 } : { r: 250, g: 248, b: 244, a: 1 });
    if (contrastRatio(fg, bg) >= minRatio) return formatRgb(fg, fg.a);
    const { h, s, l } = rgbToHsl(fg.r, fg.g, fg.b);
    let lo = isDark ? l : 0.04;
    let hi = isDark ? 0.96 : l;
    let best = isDark ? hslToRgb(h, s, hi) : hslToRgb(h, s, lo);
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) / 2;
      const cand = hslToRgb(h, s, mid);
      const ok = contrastRatio(cand, bg) >= minRatio;
      if (isDark) {
        if (ok) { best = cand; hi = mid; } else lo = mid;
      } else {
        if (ok) { best = cand; lo = mid; } else hi = mid;
      }
    }
    return formatRgb(best, fg.a);
  }

  const SCRIPT_RE = /([\u0370-\u03FF\u1F00-\u1FFF]+|[\u0590-\u05FF\uFB1D-\uFB4F]+)/g;
  const GREEK_START = /[\u0370-\u03FF\u1F00-\u1FFF]/;

  function tagUnicodeScripts(container) {
    if (!container || typeof document === 'undefined' || !document.createTreeWalker) return;
    if (container.dataset && container.dataset.scriptsTagged === '1') return;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !SCRIPT_RE.test(node.nodeValue)) { SCRIPT_RE.lastIndex = 0; return NodeFilter.FILTER_REJECT; }
        SCRIPT_RE.lastIndex = 0;
        const p = node.parentElement;
        if (!p || p.closest('.mod-greek, .mod-hebrew, script, style, code, kbd, button, input, select, textarea, .src')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const list = [];
    let n;
    while ((n = walker.nextNode())) list.push(n);
    for (const node of list) {
      const txt = node.nodeValue;
      SCRIPT_RE.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0, m;
      while ((m = SCRIPT_RE.exec(txt)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
        const sp = document.createElement('span');
        const isGrk = GREEK_START.test(m[0]);
        sp.className = isGrk ? 'greek mod-greek' : 'hebrew mod-hebrew';
        if (!isGrk) sp.dir = 'rtl';
        sp.textContent = m[0];
        frag.appendChild(sp);
        last = m.index + m[0].length;
      }
      if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    }
    if (container.dataset) container.dataset.scriptsTagged = '1';
  }

  function themeContext() {
    if (typeof document === 'undefined') return { isDark: false, bg: '', auto: true };
    const ds = document.documentElement.dataset || {};
    const isDark = ds.theme === 'dark';
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
    const bg = cs ? (cs.getPropertyValue('--textbg') || '').trim() : '';
    const auto = ds.autoModColor !== '0';
    return { isDark, bg, auto };
  }

  function applyToContainer(container, opts) {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    tagUnicodeScripts(container);
    const ctx = opts || themeContext();
    const els = container.querySelectorAll('[style*="color"], [color], font[color], [data-orig-color]');
    for (const el of els) {
      if (el.closest('.cc-chev, .dbtn, .bvside')) continue;
      if (!('origColor' in el.dataset)) {
        const inline = el.style && el.style.color ? el.style.color : (el.getAttribute('color') || '');
        if (!inline) continue;
        el.dataset.origColor = inline;
        if (el.tagName === 'FONT' && el.hasAttribute('color')) el.removeAttribute('color');
      }
      const orig = el.dataset.origColor;
      if (!orig) continue;
      if (ctx.auto === false) {
        el.style.color = orig;
      } else {
        const adj = adjustColorForTheme(orig, !!ctx.isDark, ctx.bg);
        if (adj) el.style.color = adj;
      }
    }
  }

  function refreshAll() {
    if (typeof document === 'undefined') return;
    const ctx = themeContext();
    document.querySelectorAll('#libBody, #libFeed, #cmtBody, .bmbody, #popup .pzbody').forEach(el => applyToContainer(el, ctx));
  }

  const api = { parseCssColor, relLuma, contrastRatio, adjustColorForTheme, tagUnicodeScripts, applyToContainer, refreshAll };
  if (typeof window !== 'undefined') window.TimotheosColorAdjust = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
