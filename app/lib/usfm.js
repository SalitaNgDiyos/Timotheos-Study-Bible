/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
// USFM (Unified Standard Format Markers 2.x / 3.0: .usfm, .sfm, .ptx, folders, and .zip archives)
// and USFX (Unified Scripture Format XML: .usfx, .usfx.xml, .xml with <usfx> root, and .zip archives)
// Bible module readers for Timotheos.
// Supports all 66 canonical books plus all Deuterocanonical / Apocryphal books (67..87) and embedded
// Deuterocanonical chapters (Daniel 13-14, Daniel 3:24-90, Esther 11-16, Baruch 6, Psalms 151).
const fs = require('fs');
const path = require('path');
const canon = require('./canon');
const zip = require('./zip');
const { linkHtml } = require('./refs');

const USFM_EXT = /\.(usfm|sfm|ptx)$/i;
const USFX_EXT = /\.(usfx|usfx\.xml)$/i;

const escT = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = s => escT(s).replace(/"/g, '&quot;');

function decodeXmlEnt(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Normalize a Strong's number from USFM/USFX (e.g. "H00430" -> "H430", unfoldingWord 5-digit "G35880" -> "G3588").
 */
// unfoldingWord writes Strong's as 5 digits with a trailing 0 ("G35880" = G3588). Other files write the number as it
// is, and a module with its own numbers (e.g. G13970) must not lose its last digit. The padding is only assumed when
// every 5-digit Greek/Hebrew number in the file ends in 0 (set by padDetect before each file is read).
let padStrongs = true;
const padLetter = { G: true, H: true };
function padDetect(textOrTexts) {
  const all = Array.isArray(textOrTexts) ? textOrTexts : [textOrTexts];
  padLetter.G = padLetter.H = true;
  // iBiblia / The Bible Maker writes the numbers as they are tagged and says so in each book:
  // check this FIRST so large tagged files short-circuit in <1ms without scanning every word attribute.
  for (const t of all) {
    const s = String(t || '');
    if (/\\rem[^\n]*(?:iBiblia|The Bible Maker): Strong/i.test(s.slice(0, 8192)) ||
        /\\rem[^\n]*(?:iBiblia|The Bible Maker): Strong/i.test(s)) {
      padStrongs = false;
      padLetter.G = padLetter.H = false;
      return { padStrongs: false, G: false, H: false };
    }
  }
  // unfoldingWord writes EVERY Greek (and padded Hebrew) number with 5 digits; a number with fewer digits in a strong="…" attribute shows the file is not padded
  const attrRe = /(?:strong|\bs)="([^"]*)"/g;
  let scannedAttrs = 0;
  for (const t of all) {
    if ((!padLetter.G && !padLetter.H) || scannedAttrs >= 500) break;
    const s = String(t || '');
    attrRe.lastIndex = 0;
    let a;
    while ((a = attrRe.exec(s))) {
      scannedAttrs++;
      for (const tok of a[1].split(/[\s,;]+/)) {
        const m = /^(?:[a-z]:)?([GHgh])0*(\d+)[a-z]?$/.exec(tok);
        if (m && m[2].length < 5 && tok.replace(/^[a-z]:/, '').replace(/^[GHgh]/, '').length < 5) {
          padLetter[m[1].toUpperCase()] = false;
          if (!padLetter.G && !padLetter.H) break;
        }
      }
      if ((!padLetter.G && !padLetter.H) || scannedAttrs >= 500) break;
    }
  }
  if (!padLetter.G && !padLetter.H) {
    padStrongs = false;
    return { padStrongs: false, G: false, H: false };
  }
  const fiveRe = /(?:^|[^0-9A-Za-z])[GHgh](\d{5})(?![0-9])/g;
  let scannedFive = 0;
  for (const t of all) {
    if (scannedFive >= 500) break;
    const s = String(t || '');
    fiveRe.lastIndex = 0;
    let m;
    while ((m = fiveRe.exec(s))) {
      scannedFive++;
      if (m[1][4] !== '0') {
        padStrongs = false;
        return { padStrongs: false, G: padLetter.G, H: padLetter.H };
      }
      if (scannedFive >= 500) break;
    }
  }
  padStrongs = true;
  return { padStrongs: true, G: padLetter.G, H: padLetter.H };
}

function normStrong(raw, padCfg) {
  const usePad = padCfg ? padCfg.padStrongs : padStrongs;
  const pG = padCfg ? padCfg.G : padLetter.G;
  const pH = padCfg ? padCfg.H : padLetter.H;
  const out = [];
  for (const tok of String(raw || '').split(/[\s,;]+/)) {
    const m = /^([GHgh])0*(\d+)([a-z]?)$/.exec(tok.trim());
    if (!m) continue;
    const L = m[1].toUpperCase();
    let num = parseInt(m[2], 10);
    const suf = m[3] || '';
    // unfoldingWord USFM 3.0 appends a 5th disambiguation digit (usually 0) when raw digits === 5
    if (usePad && (L === 'G' ? pG : pH) && m[2].length === 5 && ((L === 'G' && num > 5624) || (L === 'H' && num > 8674)) && num % 10 === 0) {
      num = Math.floor(num / 10);
    }
    if (num > 0) out.push(L + num + suf);
  }
  return out;
}

/**
 * Parse a USFM/USFX reference like "GEN.1.1", "JHN 3:16", "1MA.2.5" -> Timotheos {b, c, v}
 */
function parseUbsOrTextRef(str) {
  if (!str) return null;
  const s = String(str).trim();
  const mDot = /^([A-Za-z0-9]{2,5})[.\s]+(\d+)(?:[.:](\d+))?/.exec(s);
  if (mDot) {
    const b = canon.bookFromUbsCode(mDot[1]) || canon.findBook(mDot[1]);
    if (b) return canon.normalizeRef({ b, c: +mDot[2] || 1, v: +mDot[3] || 1 });
  }
  return canon.parseRef(s);
}

/**
 * Map a (bookId, chapterNum) pair for embedded Deuterocanonical chapters when not present as standalone books.
 */
function mapDeutChapter(b, c, hasStandalone) {
  const standalone = id => hasStandalone && hasStandalone.has(id);
  if (b === 27 && c === 13 && !standalone(75)) return [75, 1];
  if (b === 27 && c === 14 && !standalone(76)) return [76, 1];
  if (b === 17 && c > 10 && !standalone(69)) return [69, c];
  if (b === 72 && c === 6 && !standalone(73)) return [73, 1];
  if (b === 19 && c === 151 && !standalone(81)) return [81, 1];
  return [b, c];
}

/**
 * Render a word with optional Strong's, morphology, and lemma into Timotheos's interactive HTML span.
 */
function renderTaggedWord(wordHtml, strongs, morphs, lemma, padCfg) {
  const st = normStrong(strongs, padCfg);
  const mo = String(morphs || '').split(/\s+/).map(x => x.trim()).filter(Boolean);
  const le = String(lemma || '').trim();
  if (!st.length && !mo.length && !le) return wordHtml;
  const attrs =
    (st.length ? ` data-strong="${escA(st.join(' '))}"` : '') +
    (mo.length ? ` data-morph="${escA(mo.join(' '))}"` : '') +
    (le ? ` data-lemma="${escA(le)}"` : '');
  return `<span class="word"${attrs}>${wordHtml}</span>` +
    st.map(x => `<sup class="strong" data-strong="${escA(x)}">${escT(x)}</sup>`).join('') +
    mo.map(x => `<sup class="morph" data-morph="${escA(x)}">${escT(x)}</sup>`).join('');
}

/* ============================================================================
 * 1. USFM 2.x / 3.0 Parser
 * ========================================================================== */

/**
 * Convert USFM inline markup within a single verse/heading fragment to Timotheos HTML.
 */
const CHAR_PAIR_RES = [
  ['wj', 'span', ' class="woj"'],
  ['add', 'span', ' class="added"'],
  ['nd', 'span', ' class="sc"'],
  ['sc', 'span', ' class="sc"'],
  ['bd', 'b', ''],
  ['it', 'i', ''],
  ['em', 'i', ''],
  ['bdit', 'b', ' style="font-style:italic"'],
  ['qt', 'i', ''],
  ['qs', 'i', ' class="selah"'],
  ['tl', 'i', ''],
  ['bk', 'i', ''],
  ['k', 'b', ''],
  ['sup', 'sup', ''],
].map(([tag, elem, attr]) => [
  new RegExp(`\\\\(\\+?)${tag}\\s+([\\s\\S]*?)\\\\\\1${tag}\\*`, 'g'),
  `<${elem}${attr}>`,
  `</${elem}>`,
]);

function usfmInlineToHtml(raw, state = {}) {
  let s = String(raw || '');

  const notes = [];
  if (s.includes('\\')) {
    // 1. Extract footnotes (\f / \fe) and cross-references (\x) before word/tag parsing so nested markers
    //    or URLs (e.g. tw://bible...) inside data-note attributes are never mutated or double-escaped.
    const holdNote = html => {
      if (!html) return '';
      const idx = notes.length;
      notes.push(html);
      return `\uE000N${idx}\uE001`;
    };
    if (s.includes('\\f')) {
      s = s.replace(/\\f(?:e)?\s+([^\s\\]+\s+)?([\s\S]*?)\\f(?:e)?\*/g, (_, _caller, body) => {
        const noteHtml = formatUsfmNote(body, false);
        return noteHtml ? holdNote(`<sup class="fn" data-note="${escA(noteHtml)}">f</sup>`) : '';
      });
    }
    if (s.includes('\\x')) {
      s = s.replace(/\\x\s+([^\s\\]+\s+)?([\s\S]*?)\\x\*/g, (_, _caller, body) => {
        const xrefHtml = formatUsfmNote(body, true);
        return xrefHtml ? holdNote(`<sup class="fn xref" data-note="${escA(xrefHtml)}">x</sup>`) : '';
      });
    }

    // 2. Strip figures \fig ... \fig* and alternate verse/chapter numbers \va...\va*, \vp...\vp*, \ca...\ca*
    if (s.includes('\\')) {
      s = s.replace(/\\(?:fig|va|vp|ca)\b[\s\S]*?\\(?:fig|va|vp|ca)\*/g, '');
    }

    // 3. Handle USFM 3.0 alignment milestones (\zaln-s |... \* ... \zaln-e\*), word tags (\w ... \w* and nested \+w ... \+w*),
    //    and USFM 2.x trailing \wg / \wh / \wm tags in a single pass.
    if (s.includes('\\')) {
      const zalnStack = [];
      s = s.replace(
        /\\zaln-s\s*\|([^\\]*?)\\\*|\\zaln-e\\\*|\\(\+?)w\s+([\s\S]*?)\\\2w\*((?:\s*\\\+?w[ghm]\s+[\s\S]*?\\\+?w[ghm]\*)*)/g,
        (m, zAttrs, _plus, wBody, trailing) => {
          if (zAttrs !== undefined) {
            const st = (/x-strong=["']([^"']*)["']/.exec(zAttrs) || [])[1] || '';
            const mo = (/x-morph=["']([^"']*)["']/.exec(zAttrs) || [])[1] || '';
            const le = (/x-lemma=["']([^"']*)["']/.exec(zAttrs) || [])[1] || '';
            zalnStack.push({ st, mo, le });
            return '';
          }
          if (m.startsWith('\\zaln-e')) {
            zalnStack.pop();
            return '';
          }
          if (wBody !== undefined) {
            let extraAttrs = '';
            if (trailing) {
              const sts = [], mos = [];
              for (const tm of trailing.matchAll(/\\\+?w([ghm])\s+([\s\S]*?)\\\+?w\1\*/gi)) {
                const k = tm[1].toLowerCase(), val = tm[2].trim();
                if (!val) continue;
                if (k === 'g' || k === 'h') sts.push(val);
                else if (k === 'm') mos.push(val);
              }
              if (sts.length) extraAttrs += ` strong="${sts.join(' ')}"`;
              if (mos.length) extraAttrs += ` x-morph="${mos.join(' ')}"`;
            }
            const bodyWithExtra = extraAttrs
              ? (wBody.includes('|') ? `${wBody}${extraAttrs}` : `${wBody}|${extraAttrs.trim()}`)
              : wBody;
            return renderUsfmWord(bodyWithExtra, zalnStack[zalnStack.length - 1], state);
          }
          return m;
        }
      );
    }

    // Strip any other remaining USFM 3.0 milestones like \ts\*, \qt-s |...\*, \qt-e\*
    if (s.includes('\\')) {
      s = s.replace(/\\[a-z0-9]+-[se](?:\s*\|[^\\]*?)?\\\*/gi, '').replace(/\\ts\\\*/gi, '');
    }

    // 4. Standalone \wg / \wh (and nested \+wg / \+wh) not preceded by \w
    if (s.includes('\\')) {
      s = s.replace(/\\(\+?)w([gh])\s+([\s\S]*?)\\\1w\2\*/gi, (_, _p, l, rawVal) => {
        const val = rawVal.trim();
        const st = normStrong(/^[GH]?\d/i.test(val) ? (/^[GH]/i.test(val) ? val : l.toUpperCase() + val) : '', state.pad);
        if (!st.length) return escT(val);
        state.hasStrongs = true;
        return st.map(x => `<sup class="strong" data-strong="${escA(x)}">${escT(x)}</sup>`).join('');
      });
    }

    // 5. Paired character markers (precompiled regexes, early exit when no backslashes remain)
    if (s.includes('\\')) {
      for (let pass = 0; pass < 3 && s.includes('\\'); pass++) {
        const before = s;
        for (let i = 0; i < CHAR_PAIR_RES.length; i++) {
          const [re, open, close] = CHAR_PAIR_RES[i];
          if (!s.includes('\\')) break;
          s = s.replace(re, (_, _p, inner) => open + inner + close);
        }
        if (s === before) break;
      }
    }

    // Strip any remaining unknown paired or unpaired backslash markers cleanly
    if (s.includes('\\')) {
      s = s.replace(/\\\+?[a-z0-9-]+\*/gi, '');
      s = s.replace(/\\\+?[a-z0-9-]+\s?/gi, '');
    }
  }
  // Clean up USFM ~ (non-breaking space) and // (optional line break) outside HTML tags and URLs
  if (s.includes('~')) s = s.replace(/(<[^>]+>)|~/g, (m, tag) => tag || '\u00A0');
  if (s.includes('//')) s = s.replace(/(<[^>]+>)|([A-Za-z]+:\/\/[^\s<]+)|(\s*\/\/\s*)/g, (m, tag, url) => tag || url || '<br>');
  // Restore footnotes and cross-references
  if (notes.length) s = s.replace(/\uE000N(\d+)\uE001/g, (_, idx) => notes[+idx] || '');
  return s.replace(/\s+/g, ' ').trim();
}

function renderUsfmWord(wBody, zaln, state) {
  const parts = String(wBody || '').split('|');
  const wordText = escT(parts[0].trim());
  if (!wordText) return '';
  const attrStr = parts.slice(1).join('|').trim();
  let strongs = '', morphs = '', lemma = '';
  if (attrStr) {
    if (!attrStr.includes('=')) {
      strongs = attrStr;
    } else {
      strongs = ((/(?:x-)?strong=["']([^"']*)["']/i.exec(attrStr) || [])[1]) || '';
      morphs = ((/(?:x-)?morph=["']([^"']*)["']/i.exec(attrStr) || [])[1]) || '';
      lemma = ((/(?:x-)?lemma=["']([^"']*)["']/i.exec(attrStr) || [])[1]) || '';
    }
  }
  if (zaln) {
    if (!strongs && zaln.st) strongs = zaln.st;
    if (!morphs && zaln.mo) morphs = zaln.mo;
    if (!lemma && zaln.le) lemma = zaln.le;
  }
  if (strongs) state.hasStrongs = true;
  return renderTaggedWord(wordText, strongs, morphs, lemma, state && state.pad);
}

function formatUsfmNote(body, isXref) {
  let s = String(body || '');
  s = s.replace(/~/g, '\u00A0').replace(/([A-Za-z]+:\/\/[^\s\\]+)|(\s*\/\/\s*)/g, (m, url) => url || ' ');
  s = s.replace(/\\(\+?)w\s+([^\\|]*?)(?:\|[^\\]*?)?\\\1w\*/g, '$2');
  const tags = [];
  const mark = h => { const i = tags.length; tags.push(h); return `\uE002T${i}\uE003`; };
  const wrap = (txt, open, close) => mark(open) + txt + mark(close);
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/\\(\+?)(?:bk|it|em)\s+([\s\S]*?)\\\1(?:bk|it|em)\*/gi, (_, _p, inner) => wrap(inner.trim(), '<i>', '</i>'));
    s = s.replace(/\\(\+?)(?:bd|k)\s+([\s\S]*?)\\\1(?:bd|k)\*/gi, (_, _p, inner) => wrap(inner.trim(), '<b>', '</b>'));
    s = s.replace(/\\(\+?)(?:nd|sc)\s+([\s\S]*?)\\\1(?:nd|sc)\*/gi, (_, _p, inner) => wrap(inner.trim(), '<span class="sc">', '</span>'));
    s = s.replace(/\\(\+?)(?:wh|wg|wm|tl|qt)\s+([\s\S]*?)\\\1(?:wh|wg|wm|tl|qt)\*/gi, (_, _p, inner) => inner.trim());
    s = s.replace(/\\(\+?)fq(?:a)?\s+([\s\S]*?)\\\1fq(?:a)?\*/gi, (_, _p, inner) => wrap(inner.trim(), '<i>', '</i>') + ' ');
    s = s.replace(/\\(\+?)(?:fr|xo)\s+([\s\S]*?)\\\1(?:fr|xo)\*/gi, (_, _p, inner) => wrap(inner.trim(), '<b>', '</b>') + ' ');
    s = s.replace(/\\(\+?)(?:fk|xk)\s+([\s\S]*?)\\\1(?:fk|xk)\*/gi, (_, _p, inner) => wrap(inner.trim() + ':', '<b>', '</b>') + ' ');
    s = s.replace(/\\(\+?)(?:ft|xt|fv|fl|fp)\s+([\s\S]*?)\\\1(?:ft|xt|fv|fl|fp)\*/gi, (_, _p, inner) => inner);
  }
  s = s.replace(/\\(?:fr|xo)\s+([^\\]+)/g, (_, r) => wrap(r.trim(), '<b>', '</b>') + ' ');
  s = s.replace(/\\(?:fk|xk)\s+([^\\]+)/g, (_, k) => wrap(k.trim() + ':', '<b>', '</b>') + ' ');
  s = s.replace(/\\(?:fq|fqa)\s+([^\\]+)/g, (_, q) => wrap(q.trim(), '<i>', '</i>') + ' ');
  s = s.replace(/\\(?:ft|xt|fv|fl|fp)\s+([^\\]+)/g, (_, t) => t + ' ');
  s = s.replace(/\\\+?[a-z0-9-]+\*?/gi, '');
  s = escT(s).replace(/\uE002T(\d+)\uE003/g, (_, idx) => tags[+idx] || '');
  s = s.replace(/\s+/g, ' ').replace(/([“‘(])\s+/g, '$1').replace(/\s+([”’).,;:!?])/g, '$1').trim();
  return isXref ? linkHtml(s) : s;
}

/**
 * Parse one or more USFM text strings into a Timotheos book/chapter/verse map.
 */
/**
 * Extract a common Bible title shared across 2+ USFM book texts (from identical \id <BOOK> <description> headers).
 */
function commonUsfmTitle(texts) {
  if (!Array.isArray(texts) || texts.length < 2) return '';
  const descs = [];
  for (const t of texts) {
    const clean = String(t || '').replace(/^\uFEFF/, '');
    const m = /^\\id\s+[A-Za-z0-9]{2,5}\s+(.+)$/m.exec(clean);
    if (!m) return '';
    const d = m[1].trim();
    if (!d) return '';
    descs.push(d);
  }
  if (descs.length < 2) return '';
  const first = descs[0];
  return descs.every(d => d === first) ? first : '';
}

/**
 * Map a USFM or USFX paragraph/poetry/indent marker to canonical Timotheos break + indent level:
 *  - \p / <p sfm="p"> -> { brk: 'cm', pi: 0 } (spaced paragraph break, equivalent to <CM>)
 *  - \pi1..3 / <p sfm="pi1..3"> / \pm* / \mi -> { brk: 'cm', pi: 1..3 } (equivalent to <CM><PI1..3>)
 *  - \m / <p sfm="m"> / \nb / \pc / \pr / \cls -> { brk: 'ci', pi: 0 } (tight break, no gap, equivalent to <CI>)
 *  - \q1..4 / <q level="1..4" sfm="q1..4"> / \li1..3 / \qm1..2 -> { brk: 'cl', pi: 1..4 } (equivalent to <CL><PI1..4>)
 *  - \b / <b/> -> { brk: 'cm', pi: 0 } (blank line vertical gap)
 */
function classifyParaMarker(rawTag, levelAttr = '') {
  const t = String(rawTag || '').toLowerCase().trim();
  const attrLvl = parseInt(levelAttr, 10) || 0;
  if (!t || t === 'p' || t === 'b') return { brk: 'cm', pi: 0, pf: 0 };
  if (/^pi(\d)?$/.test(t)) {
    const n = parseInt(t.slice(2), 10) || attrLvl || 1;
    return { brk: 'cm', pi: Math.min(7, Math.max(1, n)), pf: 1 };
  }
  if (/^(?:pmo|pm)$/.test(t)) return { brk: 'cm', pi: 1, pf: 1 };
  if (/^(?:pmc|pmr|mi)$/.test(t)) return { brk: 'cm', pi: 1, pf: 0 };
  if (/^(?:m|nb|pc|pr|cls)$/.test(t)) return { brk: 'ci', pi: 0, pf: 0 };
  if (/^q(\d)?$/.test(t)) {
    const n = parseInt(t.slice(1), 10) || attrLvl || 1;
    return { brk: 'cl', pi: Math.min(7, Math.max(1, n)), pf: 0 };
  }
  if (/^(?:qm|li)(\d)?$/.test(t)) {
    const n = parseInt(t.slice(2), 10) || attrLvl || 1;
    return { brk: 'cl', pi: Math.min(7, Math.max(1, n)), pf: 0 };
  }
  if (/^(?:qr|qc|qd)$/.test(t)) return { brk: 'cl', pi: Math.min(7, Math.max(1, attrLvl || 1)), pf: 0 };
  return { brk: 'cm', pi: 0, pf: 0 };
}

function mergePendingPara(prev, next) {
  if (!prev) return next;
  if (!next) return prev;
  return {
    brk: (prev.brk === 'cm' || next.brk === 'cm') ? 'cm' : next.brk,
    pi: next.pi,
    pf: next.pf || 0
  };
}

function pbrSpan(pm, { leadFirst = false } = {}) {
  if (!pm) return '';
  const pfAttr = pm.pf > 0 ? ` data-pf="${pm.pf}"` : '';
  if (leadFirst) {
    return (pm.pi > 0 || pm.pf > 0) ? `<span class="pbr"${pm.pi > 0 ? ` data-pi="${pm.pi}"` : ''}${pfAttr}></span>` : '';
  }
  const piAttr = (pm.pi > 0 || pm.brk === 'cl') ? ` data-pi="${pm.pi}"` : '';
  return `<span class="pbr ${pm.brk}"${piAttr}${pfAttr}></span>`;
}

const HAS_STRONGS_LINE_RE = /(?:strong\s*=|\\zaln-s[^\\]*x-strong\s*=|\\\+?w[gh]\s|\\\+?w\s+[^\\|]*\|\s*[GH]\d)/i;

function compileUsfmSeg(seg, meta) {
  if (typeof seg.html === 'string') return seg.html;
  const htmlBody = usfmInlineToHtml(seg.raw, meta)
    .replace(/(<span class="pbr[^>]*"><\/span>)\s+/g, '$1')
    .replace(/\s+(<span class="pbr\b)/g, '$1');
  if (!htmlBody && !seg.head) return '';
  return (seg.head || '') + (seg.lead || '') + htmlBody + (seg.trail || '');
}

function compileLazyVerse(lazy, meta) {
  const segs = lazy.segs;
  let out = '';
  let hadSuf = false;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    const html = compileUsfmSeg(seg, meta);
    if (i === 0) {
      const sufLead = seg.suf ? `<sup class="vsub">${escT(seg.suf)}</sup>` : '';
      out = '<_HTML_>' + sufLead + html;
      hadSuf = !!seg.suf;
    } else if (seg.suf) {
      out += ` <sup class="vnum vsub">${seg.v}${escT(seg.suf)}</sup>${html}`;
      hadSuf = true;
    } else if (hadSuf) {
      out += ` <sup class="vnum vsub">${seg.v}</sup>${html}`;
    } else {
      out += ' ' + html;
    }
  }
  return out;
}

class LazyVerseMap extends Map {
  constructor(meta) {
    super();
    this._meta = meta;
  }
  get(key) {
    const val = super.get(key);
    if (val == null || typeof val === 'string') return val;
    const html = compileLazyVerse(val, this._meta);
    super.set(key, html);
    return html;
  }
}

function parseUsfmTexts(texts) {
  const pad = padDetect(texts);
  const meta = { title: '', abbr: '', about: '', lang: '', hasStrongs: false, pad };
  const sharedIdTitle = commonUsfmTitle(texts);
  const standaloneBooks = new Set();
  const entries = []; // [{b, c, v, suf, raw, head, lead, trail}]
  const bookMeta = {}, bookOrder = [];   // each book's own code and names (\toc2, \toc3, \h, \toc1, \mt1), in the order of the file

  for (const text of texts) {
    const lines = String(text || '').split(/\r?\n|\r/);
    if (lines.length && lines[0].charCodeAt(0) === 0xFEFF) lines[0] = lines[0].slice(1);
    let curBook = null;
    let curChap = -1;
    let curVerse = 0;
    let curVSuf = '';
    let chapHasVerse = false;
    let pendingHeading = '';
    let pendingPara = null;
    let vBuf = '';

    const flushVerse = (trailBreak = '') => {
      if (!curBook || curChap < 0 || !curVerse) { vBuf = ''; return; }
      const raw = vBuf;
      vBuf = '';
      if (!raw.trim() && !pendingHeading) return;
      const lead = pbrSpan(pendingPara, { leadFirst: !chapHasVerse && !pendingHeading });
      const head = pendingHeading;
      pendingHeading = '';
      pendingPara = null;
      chapHasVerse = true;
      entries.push({ b: curBook, c: curChap, v: curVerse, suf: curVSuf, raw, head, lead, trail: trailBreak });
    };

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim();
      if (!line) continue;
      if (!meta.hasStrongs && line.indexOf('\\') !== -1 && HAS_STRONGS_LINE_RE.test(line)) {
        meta.hasStrongs = true;
      }
      if (line.startsWith('#')) {
        const mMeta = /^#\s*timotheos\.(title|abbr|abbrev|lang|author|description|about)\s*=\s*(.*)$/i.exec(line);
        if (mMeta) {
          const k = mMeta[1].toLowerCase() === 'abbrev' ? 'abbr' : mMeta[1].toLowerCase();
          meta[k] = mMeta[2].trim().replace(/\\n/g, '\n');
        }
        continue;
      }

      const mId = /^\\id\s+([A-Za-z0-9]{2,5})(?:\s+(.*))?$/.exec(line);
      if (mId) {
        flushVerse();
        curBook = canon.bookIdForCode(mId[1]);
        if (curBook && curBook >= 67) standaloneBooks.add(curBook);
        if (curBook && !bookMeta[curBook]) { bookMeta[curBook] = { code: mId[1].toUpperCase() }; bookOrder.push(curBook); }
        curChap = -1;
        curVerse = 0;
        curVSuf = '';
        chapHasVerse = false;
        pendingHeading = '';
        pendingPara = null;
        if (mId[2] && !meta.about) meta.about = escT(mId[2].trim());
        continue;
      }

      if (!curBook) continue;
      const mName = /^\\(h|toc[1-3]|mt1?)\s+(.+)$/.exec(line);
      if (mName && curChap < 0) { const k = mName[1] === 'mt' ? 'mt1' : mName[1], bm = bookMeta[curBook]; const t = plainName(mName[2]); if (bm && t && !bm[k]) bm[k] = t; }
      if (/^\\(ide|sts|rem|h|toc[1-3]?|mt[1-4]?|mte[1-2]?|cl|cp|i[pm]|iot|io[1-4]?|is[1-2]?|ili[1-4]?)\b/.test(line)) continue;

      const mChap = /^\\c\s+(\d+)/.exec(line);
      if (mChap) {
        flushVerse();
        curChap = parseInt(mChap[1], 10);
        curVerse = 0;
        curVSuf = '';
        chapHasVerse = false;
        pendingHeading = '';
        pendingPara = null;
        continue;
      }

      if (curChap < 0) continue;

      const mSec = /^\\(s[1-4]?|ms[1-3]?|mr|d|sp|r)\b\s*(.*)$/.exec(line);
      if (mSec) {
        flushVerse();
        curVerse = 0;
        pendingPara = null;
        const mk = mSec[1];
        const txt = usfmInlineToHtml(mSec[2], meta);
        if (txt) {
          if (mk === 'r') {
            pendingHeading += `<span class="heading h3">${linkHtml(txt)}</span>`;
          } else if (mk === 'd' || mk === 'sp') {
            pendingHeading += `<span class="heading h3"><i>${txt}</i></span>`;
          } else {
            const lvl = mk.endsWith('2') ? 'h2' : mk.endsWith('3') || mk.endsWith('4') ? 'h3' : 'h1';
            pendingHeading += `<span class="heading ${lvl}">${txt}</span>`;
          }
        }
        continue;
      }

      let rest = line;
      const mPar = /^\\(p|m|pmo|pm|pmc|pmr|pi[1-7]?|mi|nb|pc|pr|cls|q[1-4]?|qr|qc|qm[1-2]?|qd|b|li[1-3]?)\b\s*(.*)$/.exec(rest);
      if (mPar) {
        const pm = classifyParaMarker(mPar[1]);
        rest = mPar[2];
        if (!rest || /^\\v\s+\d+/.test(rest)) {
          if (curVerse > 0) {
            flushVerse();
            curVerse = 0;
          }
          pendingPara = mergePendingPara(pendingPara, pm);
        } else if (curVerse > 0) {
          if (vBuf.trim()) vBuf += pbrSpan(pm);
          else pendingPara = mergePendingPara(pendingPara, pm);
        } else {
          pendingPara = mergePendingPara(pendingPara, pm);
        }
      }

      if (!rest) continue;

      const vParts = rest.split(/(?=\\v\s+\d+)/);
      for (const part of vParts) {
        const mv = /^\\v\s+(\d+)(?:-\d+)?([a-z])?(?=\s|\\|$)\s*([\s\S]*)$/i.exec(part);
        if (mv) {
          flushVerse();
          curVerse = parseInt(mv[1], 10);
          curVSuf = (mv[2] || '').toLowerCase();
          vBuf = mv[3] || '';
        } else if (curVerse > 0) {
          vBuf += (vBuf && !/<span class="pbr[^>]*"><\/span>$/.test(vBuf) ? ' ' : '') + part;
        }
      }
    }
    flushVerse();
  }

  if (!meta.title && sharedIdTitle) meta.title = sharedIdTitle;
  return withBookNames(finalizeParsedBible(entries, standaloneBooks, meta), bookMeta, bookOrder);
}

/** a book name from \toc2 etc.: no markers, no extra spaces */
function plainName(s) { return String(s || '').replace(/\\[a-z0-9]+\*?/gi, '').replace(/\s+/g, ' ').trim().slice(0, 80); }
/** the Bible's own book names and book order go with the parsed Bible: name (toc2, else h, toc1, mt1), short name (toc3) */
function withBookNames(parsed, bookMeta, bookOrder) {
  const names = {};
  for (const [b, m] of Object.entries(bookMeta)) {
    const name = m.toc2 || m.h || m.toc1 || m.mt1 || '', abbr = m.toc3 || '';
    names[b] = { code: m.code, name, abbr, long: m.toc1 || '' };
    canon.nameExtraBook(+b, name, abbr);
  }
  parsed.bookNames = names;
  parsed.bookOrder = bookOrder.filter(b => (parsed.books[b] && parsed.books[b].length) || (parsed.chapter0 && parsed.chapter0[b]));
  return parsed;
}

/* ============================================================================
 * 2. USFX (Unified Scripture Format XML) Parser
 * ========================================================================== */

function parseUsfxXml(xmlStr) {
  padDetect(xmlStr);
  const meta = { title: '', abbr: '', about: '', lang: '', hasStrongs: false };
  const standaloneBooks = new Set();
  const entries = [];
  const usfxMeta = {}, usfxOrder = [];

  const s = String(xmlStr || '').replace(/^\uFEFF/, '');
  const mLang = /<languageCode>\s*([^<]+?)\s*<\/languageCode>/i.exec(s);
  if (mLang) meta.lang = decodeXmlEnt(mLang[1].trim());

  // Extract each <book id="..."> ... </book>
  const bookRe = /<book\b([^>]*)>([\s\S]*?)<\/book>/gi;
  let bm;
  while ((bm = bookRe.exec(s))) {
    const attrs = bm[1] || '';
    const body = bm[2] || '';
    let code = ((/\bid\s*=\s*["']([^"']+)["']/i.exec(attrs) || [])[1]) || '';
    if (!code) {
      const mIdTag = /<id\b[^>]*\bid\s*=\s*["']([^"']+)["']/i.exec(body) || /<id\b[^>]*>\s*([A-Za-z0-9]{2,5})\b/i.exec(body);
      if (mIdTag) code = mIdTag[1];
    }
    const b = canon.bookIdForCode(code);
    if (!b) continue;
    if (b >= 67) standaloneBooks.add(b);
    if (!usfxMeta[b]) {
      const m = { code: String(code).toUpperCase() };
      const g = re => { const x = re.exec(body); return x ? plainName(decodeXmlEnt(x[1].replace(/<[^>]+>/g, ''))) : ''; };
      m.h = g(/<h\b[^>]*>([\s\S]*?)<\/h>/i);
      for (const lv of [1, 2, 3]) m['toc' + lv] = g(new RegExp('<toc\\b[^>]*level\\s*=\\s*["\']' + lv + '["\'][^>]*>([\\s\\S]*?)<\\/toc>', 'i'));
      usfxMeta[b] = m; usfxOrder.push(b);
    }

    let curChap = -1;
    let curVerse = 0;
    let curVSuf = '';
    let chapHasVerse = false;
    let pendingHeading = '';
    let pendingPara = null;
    let vBuf = '';

    const flushVerse = (trailBreak = '') => {
      if (!b || curChap < 0 || !curVerse) { vBuf = ''; return; }
      const cleaned = vBuf
        .replace(/^(\s*<br>\s*)+/, '')
        .replace(/(\s*<br>\s*)+$/, '')
        .replace(/\s+/g, ' ')
        .replace(/(<span class="pbr[^>]*"><\/span>)\s+/g, '$1')
        .replace(/\s+(<span class="pbr\b)/g, '$1')
        .trim();
      vBuf = '';
      if (!cleaned && !pendingHeading) return;
      const lead = pbrSpan(pendingPara, { leadFirst: !chapHasVerse && !pendingHeading });
      entries.push({ b, c: curChap, v: curVerse, suf: curVSuf, html: (pendingHeading || '') + lead + cleaned + trailBreak });
      pendingHeading = '';
      pendingPara = null;
      chapHasVerse = true;
    };

    // Tokenize tags and text inside <book>
    const tokRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
    let tm;
    const skipStack = [];
    const tagStack = [];
    let inHeading = null; // 'h1' | 'h2' | 'h3' | 'd' | 'r'
    let headingBuf = '';
    let inNote = null;    // { kind: 'f'|'x', buf: '' }
    let inWord = null;    // { strongs, morphs, lemma, buf: '' }

    while ((tm = tokRe.exec(body))) {
      if (tm[0].startsWith('<!') || tm[0].startsWith('<?')) continue;
      const isClose = tm[1] === '/';
      const rawTag = tm[2];
      const tag = rawTag ? rawTag.toLowerCase() : '';
      const tAttrs = tm[3] || '';
      const selfClose = tm[4] === '/';
      const textNode = tm[5];

      if (textNode !== undefined) {
        if (skipStack.length) continue;
        const decoded = escT(decodeXmlEnt(textNode));
        if (inNote) { inNote.buf += decoded; continue; }
        if (inWord) { inWord.buf += decoded; continue; }
        if (inHeading) { headingBuf += decoded; continue; }
        if (curChap >= 0 && curVerse > 0) vBuf += decoded;
        continue;
      }

      // Chapter <c id="1"/> or <c id="1"> and Verse <v id="1"/> or <ve/> always end any skipped header block
      if (tag === 'c') {
        skipStack.length = 0;
        if (!isClose) {
          flushVerse();
          const cid = (/\bid\s*=\s*["'](\d+)["']/i.exec(tAttrs) || [])[1];
          if (cid !== undefined) { curChap = parseInt(cid, 10); curVerse = 0; curVSuf = ''; chapHasVerse = false; pendingHeading = ''; pendingPara = null; }
        }
        continue;
      }
      if (tag === 'v') {
        skipStack.length = 0;
        if (isClose) {
          flushVerse();
          curVerse = 0;
          curVSuf = '';
        } else {
          flushVerse();
          const vm = /\bid\s*=\s*["'](\d+)(?:-\d+)?([a-z])?/i.exec(tAttrs);
          if (vm) { curVerse = parseInt(vm[1], 10); curVSuf = (vm[2] || '').toLowerCase(); }
        }
        continue;
      }
      if (tag === 've') {
        flushVerse();
        curVerse = 0;
        curVSuf = '';
        continue;
      }

      // If currently inside a skipped header/intro tag (<id>, <h>, <toc>, <mt>, <p sfm="mt">, etc.),
      // pop when the matching closing tag is reached and skip everything inside.
      if (skipStack.length) {
        if (isClose && skipStack[skipStack.length - 1] === tag) {
          skipStack.pop();
        } else if (!isClose && !selfClose && skipStack[skipStack.length - 1] === tag) {
          skipStack.push(tag);
        }
        continue;
      }

      // Skip book-level metadata tags (<id>, <h>, <toc>, <mt>, <rem>, <sts>, <periph>)
      if (['id', 'h', 'toc', 'mt', 'mte', 'rem', 'sts', 'periph', 'cl', 'cp'].includes(tag)) {
        if (!selfClose && !isClose) skipStack.push(tag);
        continue;
      }

      // Footnotes <f>...</f>, <fe>...</fe> and Cross-references <x>...</x>
      if (tag === 'f' || tag === 'fe' || tag === 'x') {
        if (!isClose && !selfClose) {
          inNote = { kind: tag === 'x' ? 'x' : 'f', buf: '' };
        } else if (isClose && inNote) {
          const noteHtml = inNote.kind === 'x' ? linkHtml(inNote.buf.trim()) : inNote.buf.trim();
          if (noteHtml && curChap > 0 && curVerse > 0) {
            vBuf += `<sup class="fn${inNote.kind === 'x' ? ' xref' : ''}" data-note="${escA(noteHtml)}">${inNote.kind}</sup>`;
          }
          inNote = null;
        }
        continue;
      }
      if (inNote) {
        if (tag === 'fr' || tag === 'xo' || tag === 'fk' || tag === 'xk') {
          inNote.buf += isClose ? '</b> ' : '<b>';
        } else if (tag === 'fq' || tag === 'fqa') {
          inNote.buf += isClose ? '</i> ' : '<i>';
        } else if (tag === 'ref' && !isClose) {
          const tgt = (/\btgt\s*=\s*["']([^"']+)["']/i.exec(tAttrs) || [])[1];
          const r = parseUbsOrTextRef(tgt);
          if (r) { inNote.buf += `<a class="link" data-href="tw://bible.*?id=${r.b}.${r.c}.${r.v}">`; inNote.inRef = true; }
        } else if (tag === 'ref' && isClose && inNote.inRef) {
          inNote.buf += '</a>';
          inNote.inRef = false;
        }
        continue;
      }

      // Headings: <s level="1">...</s>, <d>...</d>, <ms>...</ms>
      if (tag === 's' || tag === 'd' || tag === 'ms') {
        if (!isClose && !selfClose) {
          flushVerse();
          curVerse = 0;
          pendingPara = null;
          const lvl = (/\blevel\s*=\s*["'](\d+)["']/i.exec(tAttrs) || [])[1] || '1';
          inHeading = tag === 'd' ? 'd' : `h${Math.min(3, +lvl || 1)}`;
          headingBuf = '';
        } else if (isClose && inHeading) {
          const htxt = headingBuf.trim();
          if (htxt) {
            if (inHeading === 'd') pendingHeading += `<span class="heading h3"><i>${htxt}</i></span>`;
            else pendingHeading += `<span class="heading ${inHeading}">${htxt}</span>`;
          }
          inHeading = null;
          headingBuf = '';
        }
        continue;
      }

      if (tag === 'p' || tag === 'q') {
        if (!isClose && !selfClose) {
          const sfm = ((/\bsfm\s*=\s*["']([^"']+)["']/i.exec(tAttrs) || [])[1] || '').toLowerCase();
          const lvlAttr = (/\blevel\s*=\s*["'](\d+)["']/i.exec(tAttrs) || [])[1] || '';
          if (/^(mt|mte|h|toc|ip|im|iot|io|is|ide|sts|rem)/.test(sfm)) {
            skipStack.push(tag);
            continue;
          }
          if (/^(s[1-4]?|ms[1-3]?|d|r|sp)$/.test(sfm)) {
            flushVerse();
            curVerse = 0;
            pendingPara = null;
            inHeading = sfm === 'd' || sfm === 'sp' ? 'd' : sfm === 'r' ? 'r' : sfm.endsWith('2') ? 'h2' : sfm.endsWith('3') ? 'h3' : 'h1';
            headingBuf = '';
            tagStack.push({ tag, isHeading: true });
            continue;
          }
          const pm = classifyParaMarker(sfm || tag, lvlAttr);
          tagStack.push({ tag, isHeading: false, pm });
          if (curVerse > 0) {
            if (vBuf.trim()) vBuf += pbrSpan(pm);
            else pendingPara = mergePendingPara(pendingPara, pm);
          } else {
            pendingPara = mergePendingPara(pendingPara, pm);
          }
        } else if (isClose) {
          const top = tagStack.pop();
          if (top && top.isHeading && inHeading) {
            const htxt = headingBuf.trim();
            if (htxt) {
              if (inHeading === 'r') pendingHeading += `<span class="heading h3">${linkHtml(htxt)}</span>`;
              else if (inHeading === 'd') pendingHeading += `<span class="heading h3"><i>${htxt}</i></span>`;
              else pendingHeading += `<span class="heading ${inHeading}">${htxt}</span>`;
            }
            inHeading = null;
            headingBuf = '';
          }
        }
        continue;
      }

      // Word tag <w s="H0430" m="..." l="...">...</w>
      if (tag === 'w') {
        if (!isClose && !selfClose) {
          const st = ((/\b(?:s|strong)\s*=\s*["']([^"']+)["']/i.exec(tAttrs) || [])[1]) || '';
          const mo = ((/\b(?:m|morph)\s*=\s*["']([^"']+)["']/i.exec(tAttrs) || [])[1]) || '';
          const le = ((/\b(?:l|lemma)\s*=\s*["']([^"']+)["']/i.exec(tAttrs) || [])[1]) || '';
          if (st) meta.hasStrongs = true;
          inWord = { strongs: st, morphs: mo, lemma: le, buf: '' };
        } else if (isClose && inWord) {
          const rendered = renderTaggedWord(inWord.buf, inWord.strongs, inWord.morphs, inWord.lemma);
          if (inHeading) headingBuf += rendered;
          else if (curChap >= 0 && curVerse > 0) vBuf += rendered;
          inWord = null;
        }
        continue;
      }

      // Inline formatting tags (<wj>, <add>, <nd>, <sc>, <bd>, <it>, <bdit>, <qt>, <qs>, <ref>)
      const targetAdd = txt => {
        if (inHeading) headingBuf += txt;
        else if (curChap >= 0 && curVerse > 0) vBuf += txt;
      };
      if (tag === 'wj') targetAdd(isClose ? '</span>' : '<span class="woj">');
      else if (tag === 'add') targetAdd(isClose ? '</span>' : '<span class="added">');
      else if (tag === 'nd' || tag === 'sc') targetAdd(isClose ? '</span>' : '<span class="sc">');
      else if (tag === 'bd' || tag === 'k') targetAdd(isClose ? '</b>' : '<b>');
      else if (tag === 'it' || tag === 'qt' || tag === 'qs' || tag === 'tl' || tag === 'bk') targetAdd(isClose ? '</i>' : '<i>');
      else if (tag === 'bdit') targetAdd(isClose ? '</i></b>' : '<b><i>');
      else if (tag === 'b' && selfClose) { if (curVerse > 0 && vBuf.trim()) vBuf += pbrSpan({ brk: 'cm', pi: 0 }); else pendingPara = mergePendingPara(pendingPara, { brk: 'cm', pi: 0 }); }
      else if (tag === 'ref') {
        if (!isClose && !selfClose) {
          const tgt = (/\btgt\s*=\s*["']([^"']+)["']/i.exec(tAttrs) || [])[1];
          const r = parseUbsOrTextRef(tgt);
          targetAdd(r ? `<a class="link" data-href="tw://bible.*?id=${r.b}.${r.c}.${r.v}">` : '<span>');
        } else if (isClose) {
          targetAdd('</a>');
        }
      }
    }
    flushVerse();
  }

  return withBookNames(finalizeParsedBible(entries, standaloneBooks, meta), usfxMeta, usfxOrder);
}

/**
 * Shared post-processor that builds `books`, `verseMap`, embedded Deuterocanonical chapter splits
 * (Susanna, Bel, Additions to Esther, Letter of Jeremiah, Prayer of Azariah, Psalm 151), and warnings.
 */
function finalizeParsedBible(entries, standaloneBooks, meta) {
  const verseMap = new LazyVerseMap(meta); // "b.c.v" -> '<_HTML_>' + html (compiled lazily for USFM)
  const books = {};
  const chapter0 = {};
  const slotMeta = new Map();
  const warnings = [];
  let daniel3MaxV = 0;

  for (let ei = 0; ei < entries.length; ei++) {
    const ent = entries[ei];
    const { b: rawB, c: rawC, v, suf = '' } = ent;
    const [b, c] = mapDeutChapter(rawB, rawC, standaloneBooks);
    const key = `${b}.${c}.${v}`;
    const isLazy = typeof ent.html !== 'string';
    let stored;
    if (isLazy) {
      const seg = { v, suf, raw: ent.raw, head: ent.head, lead: ent.lead, trail: ent.trail };
      const prev = Map.prototype.get.call(verseMap, key);
      if (prev != null && typeof prev !== 'string') {
        prev.segs.push(seg);
        stored = prev;
      } else {
        stored = { segs: [seg] };
        verseMap.set(key, stored);
      }
    } else {
      const html = ent.html;
      const sufLead = suf ? `<sup class="vsub">${escT(suf)}</sup>` : '';
      const tagged = '<_HTML_>' + sufLead + html;
      const prev = Map.prototype.get.call(verseMap, key);
      if (prev != null && typeof prev === 'string') {
        const prevMeta = slotMeta.get(key);
        if (suf) {
          verseMap.set(key, `${prev} <sup class="vnum vsub">${v}${escT(suf)}</sup>${html}`);
          if (prevMeta) prevMeta.hadSuf = true;
        } else if (prevMeta && prevMeta.hadSuf) {
          verseMap.set(key, `${prev} <sup class="vnum vsub">${v}</sup>${html}`);
        } else {
          verseMap.set(key, prev + ' ' + html);
        }
      } else {
        verseMap.set(key, tagged);
        slotMeta.set(key, { hadSuf: !!suf });
      }
      stored = tagged;
    }
    const rawKey = `${rawB}.${rawC}.${v}`;
    if (!verseMap.has(rawKey)) verseMap.set(rawKey, stored);
    if (b === 69 && c > 10 && !verseMap.has(`69.${c - 10}.${v}`)) {
      verseMap.set(`69.${c - 10}.${v}`, stored);
    }

    if (c === 0) {
      chapter0[b] = Math.max(chapter0[b] || 0, v);
      if (!books[b]) books[b] = [];
    } else {
      const chArr = books[b] || (books[b] = []);
      if (!chArr[c - 1] || v > chArr[c - 1]) chArr[c - 1] = v;
    }
    if (rawB === 27 && rawC === 3 && v > daniel3MaxV) daniel3MaxV = v;
  }

  if (daniel3MaxV > 35 && !books[74]) {
    let maxAz = 0;
    for (let v = 24; v <= Math.min(91, daniel3MaxV); v++) {
      const dv = Map.prototype.get.call(verseMap, `27.3.${v}`);
      if (dv) {
        maxAz = v - 23;
        verseMap.set(`74.1.${maxAz}`, dv);
      }
    }
    if (maxAz > 0) books[74] = [maxAz];
  }

  for (const b in books) {
    const arr = books[b];
    for (let i = 0; i < arr.length; i++) if (!arr[i]) arr[i] = 0;
  }

  return { verseMap, books, chapter0, warnings, meta };
}

/* ============================================================================
 * 3. Module Loaders, Probing, and Archive Bundling
 * ========================================================================== */

function isUsfmFile(name) {
  return USFM_EXT.test(name) || /\.usfm\.zip$/i.test(name);
}

function isUsfxFile(name) {
  return USFX_EXT.test(name) || /\.usfx\.zip$/i.test(name);
}

/**
 * Quick check whether an .xml file is a USFX Bible (<usfx ...> root tag in the first 4 KB).
 */
function probeXml(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, 4096, 0);
    fs.closeSync(fd);
    const head = buf.slice(0, n).toString('utf8');
    return /<usfx\b/i.test(head);
  } catch (e) {
    return false;
  }
}

function makeBibleMod(idPrefix, formatLabel, kindLabel, file, parsed) {
  const baseName = path.basename(file).replace(/[_-]?(usfm|usfx)?\.(usfm\.zip|usfx\.zip|usfx\.xml|usfm|sfm|ptx|usfx|xml)$/i, '');
  const abbr = parsed.meta.abbr || baseName.slice(0, 12);
  const title = parsed.meta.title || baseName.replace(/[_-]+/g, ' ');
  return {
    id: `${idPrefix}:${path.basename(file)}`,
    file,
    format: formatLabel,
    kind: kindLabel,
    abbr,
    title,
    props: {
      title,
      abbrev: abbr,
      lang: parsed.meta.lang || '',
      author: parsed.meta.author || '',
      description: parsed.meta.description || '',
      about: parsed.meta.about || '',
    },
    rules: [],
    books: parsed.books,
    chapter0: parsed.chapter0 || {},
    bookNames: parsed.bookNames || null,   // the Bible's own book names ({ b: { code, name, abbr } })
    bookOrder: parsed.bookOrder || null,   // and its own order of books
    warnings: parsed.warnings,
    about: parsed.meta.about || '',
    rtl: /^(heb|ara|arc|fas|urd|syr|he|ar|fa|ur)$/i.test(parsed.meta.lang || ''),
    hasStrongs: !!parsed.meta.hasStrongs,
    getVerse(b, c, v) {
      return parsed.verseMap.get(`${b}.${c}.${v}`) || null;
    },
    close() {},
    *allVerses() {
      const bks = Object.keys(parsed.books).map(Number).sort((a, b) => a - b);
      const ch0 = parsed.chapter0 || {};
      for (const b of bks) {
        const maxV0 = ch0[b] || 0;
        for (let v = 1; v <= maxV0; v++) {
          const val0 = parsed.verseMap.get(`${b}.0.${v}`);
          if (val0 != null) yield [b, 0, v, val0];
        }
        const chs = parsed.books[b] || [];
        for (let c = 1; c <= chs.length; c++) {
          const maxV = chs[c - 1] || 0;
          for (let v = 1; v <= maxV; v++) {
            const val = parsed.verseMap.get(`${b}.${c}.${v}`);
            if (val != null) yield [b, c, v, val];
          }
        }
      }
    },
  };
}

function isPerBookUsfmDir(dir, fileNames) {
  if (!Array.isArray(fileNames) || fileNames.length < 2) return false;
  const seenBooks = new Set();
  for (const f of fileNames) {
    let txt;
    try {
      const p = path.join(dir, f);
      const st = fs.statSync(p);
      if (!st.isFile()) return false;
      if (st.size > 4096) {
        const buf = Buffer.allocUnsafe(4096);
        let n = 0;
        const fd = fs.openSync(p, 'r');
        try { n = fs.readSync(fd, buf, 0, 4096, 0); } finally { fs.closeSync(fd); }
        const head = buf.subarray(0, n).toString('utf8').replace(/^\uFEFF/, '');
        if (/^#\s*timotheos\.title\s*=/m.test(head)) return false;
        const headIds = head.match(/^\\id\s+([A-Za-z0-9]{2,5})\b/gm);
        if (headIds && headIds.length > 1) return false;
      }
      txt = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
    } catch (e) { return false; }
    if (/^#\s*timotheos\.title\s*=/m.test(txt)) return false;
    const ids = [...txt.matchAll(/^\\id\s+([A-Za-z0-9]{2,5})\b/gm)].map(m => m[1]);
    if (ids.length !== 1) return false;
    const b = canon.bookFromUbsCode(ids[0]) || ids[0].toUpperCase();
    if (seenBooks.has(b)) return false;
    seenBooks.add(b);
  }
  return seenBooks.size >= 2;
}

function loadUsfm(fileOrDir) {
  const st = fs.statSync(fileOrDir);
  const texts = [];
  let coprAbout = '';
  const ABOUT_FILE_RE = /(?:^|\/)(?:copr\.htm|copr\.html|about\.htm|about\.html|readme\.html)$/i;
  if (st.isDirectory()) {
    const allFiles = fs.readdirSync(fileOrDir);
    const files = allFiles
      .filter(f => {
        if (!USFM_EXT.test(f)) return false;
        try { return fs.statSync(path.join(fileOrDir, f)).isFile(); } catch (e) { return false; }
      })
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const f of files) texts.push(fs.readFileSync(path.join(fileOrDir, f), 'utf8'));
    const af = allFiles.find(f => ABOUT_FILE_RE.test(f));
    if (af) {
      try { coprAbout = fs.readFileSync(path.join(fileOrDir, af), 'utf8').replace(/^\uFEFF/, '').trim(); } catch (e) {}
    }
  } else if (/\.zip$/i.test(fileOrDir)) {
    const buf = fs.readFileSync(fileOrDir);
    const allEnts = zip.entries(buf);
    const ents = allEnts
      .filter(e => !e.name.endsWith('/') && USFM_EXT.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const e of ents) texts.push(zip.extract(buf, e).toString('utf8'));
    const ae = allEnts.find(e => !e.name.endsWith('/') && ABOUT_FILE_RE.test(e.name));
    if (ae) {
      try { coprAbout = zip.extract(buf, ae).toString('utf8').replace(/^\uFEFF/, '').trim(); } catch (e) {}
    }
  } else {
    texts.push(fs.readFileSync(fileOrDir, 'utf8'));
  }
  const parsed = parseUsfmTexts(texts);
  if (coprAbout) parsed.meta.about = coprAbout;
  if (!Object.keys(parsed.books).length) {
    throw new Error('no readable USFM books (\\id ... \\c ... \\v ...) found in ' + path.basename(fileOrDir));
  }
  return makeBibleMod('usfm', 'USFM', 'usfm', fileOrDir, parsed);
}

function loadUsfx(file) {
  let xmlStr = '';
  if (/\.zip$/i.test(file)) {
    const buf = fs.readFileSync(file);
    const ent = zip.entries(buf).find(e => !e.name.endsWith('/') && /\.(usfx|xml)$/i.test(e.name));
    if (!ent) throw new Error('no USFX XML file found in archive ' + path.basename(file));
    xmlStr = zip.extract(buf, ent).toString('utf8');
  } else {
    xmlStr = fs.readFileSync(file, 'utf8');
  }
  const parsed = parseUsfxXml(xmlStr);
  if (!Object.keys(parsed.books).length) {
    throw new Error('no readable USFX <book> chapters/verses found in ' + path.basename(file));
  }
  return makeBibleMod('usfx', 'USFX', 'usfx', file, parsed);
}

/**
 * Bundle multiple USFM text buffers/strings into a single consolidated .usfm file sorted in canonical order.
 */
function bundleUsfmTexts(textItems, outFile, defaultTitle = '') {
  const withBook = textItems.map(txt => {
    const m = /^\\id\s+([A-Za-z0-9]{2,5})\b/m.exec(txt);
    const b = m ? (canon.bookFromUbsCode(m[1]) || 999) : 999;
    return { b, txt: String(txt || '').replace(/^\uFEFF/, '').trim() };
  }).filter(x => x.txt);
  withBook.sort((a, b) => a.b - b.b);
  const header = defaultTitle ? `# timotheos.title=${defaultTitle}\n` : '';
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, header + withBook.map(x => x.txt).join('\n\n') + '\n', 'utf8');
  return outFile;
}

module.exports = {
  USFM_EXT,
  USFX_EXT,
  isUsfmFile,
  isUsfxFile,
  isPerBookUsfmDir,
  probeXml,
  loadUsfm,
  loadUsfx,
  commonUsfmTitle,
  parseUsfmTexts,
  parseUsfxXml,
  bundleUsfmTexts,
  renderTaggedWord,
  normStrong,
  escT,
  escA,
};
