/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
// Converts app/renderer/guide.html into structured GitHub Wiki Markdown pages.
// Usage: node scripts/sync-wiki.mjs <output-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guidePath = path.join(root, 'app', 'renderer', 'guide.html');
const outDir = path.resolve(process.argv[2] || path.join(root, 'dist-wiki'));

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  hellip: '…', rarr: '→', larr: '←', times: '×', minus: '−', bull: '•', middot: '·',
  prime: '′', Prime: '″'
};
function decodeEntities(s) {
  return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, k) => {
    if (k[0] === '#') {
      const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[k] ?? ENTITIES[k.toLowerCase()] ?? m;
  });
}

function htmlToMd(fragment) {
  let s = String(fragment || '');
  s = s.replace(/<(style|script|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  // Convert HTML tables first
  s = s.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tb) => {
    const rows = [];
    for (const rm of tb.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [];
      for (const cm of rm[1].matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)) {
        const txt = htmlToMd(cm[1]).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
        cells.push(txt);
      }
      if (cells.length) rows.push(cells);
    }
    if (!rows.length) return '';
    const cols = Math.max(...rows.map(r => r.length));
    const lines = [];
    rows.forEach((r, idx) => {
      const pad = r.concat(Array(cols - r.length).fill(''));
      lines.push('| ' + pad.join(' | ') + ' |');
      if (idx === 0) lines.push('| ' + Array(cols).fill('---').join(' | ') + ' |');
    });
    return '\n\n' + lines.join('\n') + '\n\n';
  });

  // Convert <figure class="guide-fig"> images cleanly for GitHub Wiki
  s = s.replace(/<figure\b([^>]*)>[\s\S]*?<img\b[^>]*src="guide-img\/([^"]+)"[^>]*alt="([^"]*)"[^>]*>[\s\S]*?(?:<figcaption>([\s\S]*?)<\/figcaption>)?[\s\S]*?<\/figure>/gi, (_, attrs, file, alt, cap) => {
    const c = cap ? `\n*${cap.replace(/<[^>]+>/g, '').trim()}*` : '';
    if (/phone-shot/i.test(attrs)) {
      return `\n\n<img src="images/${file}" alt="${alt}" height="460">\n${c}\n\n`;
    }
    return `\n\n![${alt}](images/${file})${c}\n\n`;
  });
  // Headings
  s = s.replace(/<h([1-5])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => `\n\n${'#'.repeat(+lvl)} ${inner.trim()}\n\n`);
  // Inline formatting
  s = s.replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**');
  s = s.replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*');
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  s = s.replace(/<kbd\b[^>]*>([\s\S]*?)<\/kbd>/gi, '<kbd>$1</kbd>');
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, txt) => (href && !href.startsWith('#') ? `[${txt}](${href})` : txt));
  // Details & summary
  s = s.replace(/<details\b[^>]*>/gi, '\n\n<details>\n');
  s = s.replace(/<\/details>/gi, '\n</details>\n\n');
  s = s.replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, '<summary>$1</summary>\n\n');
  // Lists
  s = s.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${inner.replace(/\s+/g, ' ').trim()}`);
  s = s.replace(/<\/?(?:ul|ol)\b[^>]*>/gi, '\n');
  // Paragraphs, breaks, blockquotes, hr
  s = s.replace(/<br\s*\/?>/gi, '  \n');
  s = s.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => `\n\n> ${inner.trim()}\n\n`);
  s = s.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => `\n\n${inner.replace(/[ \t\r\n]+/g, ' ').trim()}\n`);
  // Strip remaining HTML tags except <kbd>, <details>, <summary>, <img>
  s = s.replace(/<(?!\/?(?:kbd|details|summary|img)\b)[^>]+>/gi, '');
  s = decodeEntities(s);
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return s + '\n';
}

const html = fs.readFileSync(guidePath, 'utf8');
const sections = {};
for (const m of html.matchAll(/<section\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/gi)) {
  sections[m[1]] = htmlToMd(m[2]);
}
const joinSecs = ids => ids.filter(id => sections[id]).map(id => sections[id]).join('\n\n---\n\n');

const pages = {
  'Home.md': `# Timotheos Study Bible — User Guide

Welcome to the official **Timotheos Study Bible** documentation, automatically kept in sync with Timotheos's built-in User Guide (\`app/renderer/guide.html\`).

Timotheos (BETA) is a free, offline Bible study program (\`AGPL-3.0-or-later\`) for **Windows, Linux, and Android** (with experimental macOS test builds) that reads **theWord**, **e-Sword** (unencrypted), **MySword**, **SWORD (CrossWire)**, **USFM**, and **USFX** modules, and lets you create theWord user modules (\`.cmt.twm\`, \`.dct.twm\`, \`.gbk.twm\`, \`.xrefs.twm\`) and USFM Bibles from imported documents.

## Desktop Guide (Windows & Linux)
- [[Getting Started & Interface|Desktop-Getting-Started]] — First launch, screen layout, and moving/arranging dockable panels
- [[Reading & Parallel Bibles|Desktop-Reading-and-Parallel-Bibles]] — Navigating passages, Bible views, Parallel Bibles, text size, and copying verses
- [[Words, Library, Search & Study|Desktop-Words-Library-and-Study]] — Dictionaries, commentaries, highlights, notes, bookmarks, verse lists, reading plans, and searching
- [[Options, Modules, Shortcuts & Tools|Desktop-Options-Modules-and-Tools]] — Skins & Options, supported module formats, keyboard shortcuts, tools, file locations, and About

## Phone & Tablet Guide (Android)
- [[Phone & Tablet Guide (Android)|Phone-and-Tablet-Guide]] — Getting started, touch gestures, Quiet Reader, reading tools, Library/Search/Study, updates, modules, and My Topical Verses

## Video Walkthroughs
- [[Video Walkthroughs|Video-Walkthroughs]] — Short screencast demos of Strong's Greek popups, Deuterocanon Parallel Bibles, Firefox theme import, and custom layouts
`,
  '_Sidebar.md': `### Timotheos User Guide
- [[Home]]
- [[Video Walkthroughs|Video-Walkthroughs]]

**Desktop (Windows & Linux)**
- [[Getting Started & Interface|Desktop-Getting-Started]]
- [[Reading & Parallel Bibles|Desktop-Reading-and-Parallel-Bibles]]
- [[Words, Library, Search & Study|Desktop-Words-Library-and-Study]]
- [[Options, Modules, Shortcuts & Tools|Desktop-Options-Modules-and-Tools]]

**Android (Phone & Tablet)**
- [[Phone & Tablet Guide|Phone-and-Tablet-Guide]]
`,
  'Desktop-Getting-Started.md': joinSecs(['start', 'screen', 'panels']),
  'Desktop-Reading-and-Parallel-Bibles.md': joinSecs(['reading', 'parallel', 'size', 'copy']),
  'Desktop-Words-Library-and-Study.md': joinSecs(['words', 'study', 'search']),
  'Desktop-Options-Modules-and-Tools.md': joinSecs(['options', 'modules', 'keys', 'tools', 'files', 'about']),
  'Phone-and-Tablet-Guide.md': '# Timotheos on Phone & Tablet (Android)\n\n' + joinSecs(['p-start', 'p-touch', 'p-a', 'p-read', 'p-study', 'p-updates', 'p-modules', 'p-notes', 'p-about'])
};

fs.mkdirSync(outDir, { recursive: true });
// Copy GUI feature illustrations to <outDir>/images/
const imgSrcDir = path.join(root, 'app', 'renderer', 'guide-img');
const imgDstDir = path.join(outDir, 'images');
if (fs.existsSync(imgSrcDir)) {
  fs.mkdirSync(imgDstDir, { recursive: true });
  for (const f of fs.readdirSync(imgSrcDir)) {
    if (/\.(svg|png|jpg|jpeg|webp)$/i.test(f)) {
      fs.copyFileSync(path.join(imgSrcDir, f), path.join(imgDstDir, f));
    }
  }
}
for (const [name, content] of Object.entries(pages)) {
  fs.writeFileSync(path.join(outDir, name), content, 'utf8');
  console.log(`Wrote ${name} (${content.length} bytes)`);
}
