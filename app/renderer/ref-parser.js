/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// Real-time Bible reference prefix filter (Spotlight) and multi-verse paste parser (up to 100 refs).
// Dual-compatible: browser (window.TimotheosRefParser) and Node (module.exports) for unit testing.
(function (root) {
  function fold(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function compact(s) {
    return fold(s).replace(/[^a-z0-9]/g, '');
  }

  /**
   * Filter books from the active Bible's nav list starting from the 1st typed letter.
   * Accepts full names, abbreviations, 3-letter prefixes (e.g. "gen", "joh", "1co"), and compact numbered forms ("1jn").
   */
  function filterBooks(query, navBooks) {
    const list = Array.isArray(navBooks) ? navBooks : [];
    const q = fold(query);
    const qc = compact(query);
    if (!q) return list.slice();

    const scored = [];
    for (let i = 0; i < list.length; i++) {
      const bk = list[i];
      const name = fold(bk.name);
      const abbr = fold(bk.abbr || '');
      const abbrs = (bk.abbrs || []).map(fold);
      const enName = bk.en ? fold(bk.en.name) : '';
      const enAbbr = bk.en ? fold(bk.en.abbr || '') : '';
      const tlName = bk.tl ? fold(bk.tl.name) : '';
      const tlAbbr = bk.tl ? fold(bk.tl.abbr || '') : '';

      const allNames = [name, abbr, enName, enAbbr, tlName, tlAbbr, ...abbrs].filter(Boolean);
      const allCompact = allNames.map(compact);

      let score = 999;
      if (allNames.includes(q) || allCompact.includes(qc)) score = 0;
      else if (name.startsWith(q) || abbr.startsWith(q) || compact(name).startsWith(qc)) score = 1;
      else if (allNames.some(x => x.startsWith(q)) || allCompact.some(x => x.startsWith(qc))) score = 2;
      else if (qc.length >= 2 && allCompact.some(x => x.includes(qc))) score = 3;

      if (score < 999) scored.push({ score, idx: i, bk });
    }
    scored.sort((a, b) => a.score - b.score || a.idx - b.idx);
    return scored.map(x => x.bk);
  }

  /**
   * Prefix-filter a numeric list (chapters or verses): "1" -> [1, 10, 11..19], "23" -> [23].
   */
  function filterNumbers(prefix, numbers) {
    const p = String(prefix || '').trim();
    if (!p) return numbers.slice();
    const out = [];
    for (let i = 0; i < numbers.length; i++) {
      const n = numbers[i];
      if (String(n).startsWith(p)) out.push(n);
    }
    return out;
  }

  function chapterListOf(bk) {
    if (!bk) return [];
    if (Array.isArray(bk.chapterList) && bk.chapterList.length) return bk.chapterList;
    const n = +bk.chapters || 0;
    const out = [];
    for (let i = 1; i <= n; i++) out.push(i);
    return out;
  }

  function verseListOf(bk, c, verseCountFn) {
    const maxV = verseCountFn ? (+verseCountFn(bk.id, c) || 0) : 0;
    const out = [];
    for (let i = 1; i <= maxV; i++) out.push(i);
    return out;
  }

  /**
   * Split a single reference string into { bookPart, hasSpaceAfterBook, rest }.
   * Handles numbered books like "1 John 3:16", "1jn 3:16", "2 Cor 5.17", "Song of Solomon 2:1".
   */
  function splitBookAndRest(raw) {
    const s = String(raw || '').replace(/^\s+/, '');
    if (!s) return { bookPart: '', hasSpace: false, rest: '' };
    // Match optional leading ordinal ("1 ", "2 ", "3 ", "I ", "II ", "III ") + book letters/spaces,
    // stopping before the first chapter number that follows whitespace (or after a 3+ letter book + space).
    const m = /^((?:[1-4]\s*|I{1,3}\s+)?[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F.' -]*?)(\s+)(\d[\s\S]*)$/.exec(s);
    if (m) {
      return { bookPart: m[1].trim(), hasSpace: true, rest: m[3] };
    }
    // Book name followed by a trailing space (ready for chapter typing)
    const mTrail = /^((?:[1-4]\s*)?[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F.' -]*?)\s+$/.exec(s);
    if (mTrail) {
      return { bookPart: mTrail[1].trim(), hasSpace: true, rest: '' };
    }
    return { bookPart: s.trim(), hasSpace: false, rest: '' };
  }

  /**
   * Live parser for the Spotlight Go-To Reference bar.
   * Accepts any non-alphanumeric separator (:, ., /, -, ,) between chapter and verse.
   */
  function parseSpotlightState(raw, navBooks, verseCountFn) {
    const text = String(raw || '');
    const trimmed = text.trim();
    if (!trimmed) {
      return {
        stage: 'book',
        book: null,
        bookMatches: (navBooks || []).slice(0, 12),
        chapter: null,
        chapterMatches: [],
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: false,
        invalid: false,
        reason: '',
        normalized: '',
      };
    }

    const { bookPart, hasSpace, rest } = splitBookAndRest(text);
    const bookMatches = filterBooks(bookPart, navBooks);

    if (!bookMatches.length) {
      return {
        stage: 'book',
        book: null,
        bookMatches: [],
        chapter: null,
        chapterMatches: [],
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: false,
        invalid: true,
        reason: `No book matches "${bookPart}"`,
        normalized: '',
      };
    }

    const topBook = bookMatches[0];
    const chList = chapterListOf(topBook);

    // Still typing book name (no space after book yet)
    if (!hasSpace) {
      return {
        stage: 'book',
        book: bookMatches.length === 1 ? topBook : null,
        bookMatches,
        chapter: null,
        chapterMatches: [],
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: false,
        invalid: false,
        reason: '',
        normalized: '',
      };
    }

    // Space entered after book -> chapter / verse stages
    const r = rest.trim();
    if (!r) {
      return {
        stage: 'chapter',
        book: topBook,
        bookMatches,
        chapter: null,
        chapterMatches: chList,
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: false,
        invalid: false,
        reason: '',
        normalized: '',
      };
    }

    // Check if user typed a chapter + separator (any special char: :, ., /, -, , or space) + optional verse/range
    const mCV = /^(\d+)\s*([^0-9\s]|\s)\s*(\d*)(?:\s*[-–—]\s*(\d*))?$/.exec(r);
    if (!mCV) {
      // Only digits typed so far -> chapter prefix filter
      if (/^\d+$/.test(r)) {
        const chNum = parseInt(r, 10);
        const chMatches = filterNumbers(r, chList);
        const exactCh = chList.includes(chNum);
        const maxCh = chList.length ? chList[chList.length - 1] : 0;
        return {
          stage: 'chapter',
          book: topBook,
          bookMatches,
          chapter: exactCh ? chNum : null,
          chapterMatches: chMatches,
          verse: null,
          verseEnd: null,
          verseMatches: exactCh ? verseListOf(topBook, chNum, verseCountFn) : [],
          valid: exactCh,
          invalid: chMatches.length === 0,
          reason: chMatches.length === 0 ? `${topBook.name} has ${maxCh} chapter${maxCh === 1 ? '' : 's'}` : '',
          normalized: exactCh ? `${topBook.name} ${chNum}` : '',
        };
      }
      return {
        stage: 'chapter',
        book: topBook,
        bookMatches,
        chapter: null,
        chapterMatches: [],
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: false,
        invalid: true,
        reason: 'Invalid chapter or verse format',
        normalized: '',
      };
    }

    const chNum = parseInt(mCV[1], 10);
    const sep = mCV[2];
    const vStr = mCV[3] || '';
    const vEndStr = mCV[4] || '';
    const maxCh = chList.length ? chList[chList.length - 1] : 0;

    if (!chList.includes(chNum)) {
      return {
        stage: 'chapter',
        book: topBook,
        bookMatches,
        chapter: null,
        chapterMatches: [],
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: false,
        invalid: true,
        reason: `${topBook.name} has ${maxCh} chapter${maxCh === 1 ? '' : 's'}`,
        normalized: '',
      };
    }

    const vList = verseListOf(topBook, chNum, verseCountFn);
    const maxV = vList.length;

    if (!vStr) {
      return {
        stage: 'verse',
        book: topBook,
        bookMatches,
        chapter: chNum,
        chapterMatches: [chNum],
        verse: null,
        verseEnd: null,
        verseMatches: vList,
        valid: false,
        invalid: false,
        reason: '',
        normalized: '',
      };
    }

    const vNum = parseInt(vStr, 10);
    const vMatches = filterNumbers(vStr, vList);
    const exactV = maxV > 0 ? (vNum >= 1 && vNum <= maxV) : vNum >= 1;

    if (!exactV) {
      return {
        stage: 'verse',
        book: topBook,
        bookMatches,
        chapter: chNum,
        chapterMatches: [chNum],
        verse: null,
        verseEnd: null,
        verseMatches: vMatches,
        valid: false,
        invalid: vMatches.length === 0,
        reason: maxV > 0 ? `${topBook.name} ${chNum} has ${maxV} verse${maxV === 1 ? '' : 's'}` : 'Invalid verse',
        normalized: '',
      };
    }

    let vEnd = null;
    if (vEndStr) {
      vEnd = parseInt(vEndStr, 10);
      if (vEnd < vNum || (maxV > 0 && vEnd > maxV)) {
        return {
          stage: 'verse',
          book: topBook,
          bookMatches,
          chapter: chNum,
          chapterMatches: [chNum],
          verse: vNum,
          verseEnd: null,
          verseMatches: [],
          valid: false,
          invalid: true,
          reason: vEnd < vNum
            ? `End verse (${vEnd}) is before start verse (${vNum})`
            : `${topBook.name} ${chNum} has ${maxV} verse${maxV === 1 ? '' : 's'}`,
          normalized: '',
        };
      }
    }

    const normRef = `${topBook.name} ${chNum}:${vNum}${vEnd && vEnd > vNum ? '-' + vEnd : ''}`;
    return {
      stage: 'verse',
      book: topBook,
      bookMatches,
      chapter: chNum,
      chapterMatches: [chNum],
      verse: vNum,
      verseEnd: vEnd && vEnd > vNum ? vEnd : null,
      verseMatches: vMatches,
      valid: true,
      invalid: false,
      reason: '',
      normalized: normRef,
      sep,
    };
  }

  /**
   * Parse single or multiple pasted verse references (up to maxRefs = 100).
   * Rules:
   *  - ';' or ',' or newline separates references (with context inheritance for same book/chapter).
   *  - ':' or '.' divides chapter and verse.
   *  - '-' (or en/em dash) means "until" (verse range, chapter range, or cross-chapter range).
   *  - If there is no ':' or '.' after the book, the number(s) are treated as whole chapter(s).
   */
  function parseMultiVerseRefs(rawText, navBooks, verseCountFn, maxRefs = 100) {
    const input = String(rawText || '').trim();
    if (!input) return { refs: [], errors: [], truncated: false };

    // Split by ; , or newline
    const tokens = input
      .replace(/[\r\n]+/g, ';')
      .split(/[;,]/)
      .map(t => t.trim())
      .filter(Boolean);

    const refs = [];
    const errors = [];
    let truncated = false;
    let curBook = null;
    let curChap = null;
    let lastHadVerse = false;

    const pushRef = item => {
      if (refs.length >= maxRefs) {
        truncated = true;
        return false;
      }
      refs.push(item);
      return true;
    };

    for (let ti = 0; ti < tokens.length; ti++) {
      const tok = tokens[ti];
      if (refs.length >= maxRefs) {
        truncated = true;
        break;
      }

      // Check if token begins with a book name
      const mBk = /^((?:[1-4]\s*|I{1,3}\s+)?[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F.' -]*?)\s+(\d[\s\S]*)$/.exec(tok);
      let rest = tok;
      if (mBk) {
        const matches = filterBooks(mBk[1].trim(), navBooks);
        if (!matches.length) {
          errors.push(`Unknown book: "${mBk[1].trim()}"`);
          continue;
        }
        curBook = matches[0];
        curChap = null;
        lastHadVerse = false;
        rest = mBk[2].trim();
      } else if (!curBook) {
        errors.push(`Missing book name in "${tok}"`);
        continue;
      }

      const chList = chapterListOf(curBook);
      const maxCh = chList.length ? chList[chList.length - 1] : 0;

      // Case 1: Cross-chapter verse range: e.g. "1:28-2:3" or "1.28-2.3"
      const mCross = /^(\d+)(?:\s*[:./]\s*|\s+)(\d+)\s*[-–—]\s*(\d+)(?:\s*[:./]\s*|\s+)(\d+)$/.exec(rest);
      if (mCross) {
        const c1 = +mCross[1], v1 = +mCross[2], c2 = +mCross[3], v2 = +mCross[4];
        if (!chList.includes(c1) || !chList.includes(c2) || c2 < c1) {
          errors.push(`Invalid chapter range in "${curBook.name} ${rest}"`);
          continue;
        }
        for (let c = c1; c <= c2; c++) {
          if (!chList.includes(c)) continue;
          const maxV = verseCountFn ? (+verseCountFn(curBook.id, c) || 0) : 0;
          const startV = c === c1 ? v1 : 1;
          const endV = c === c2 ? v2 : (maxV || v2);
          if (startV < 1 || (maxV > 0 && (startV > maxV || endV > maxV)) || endV < startV) {
            errors.push(`Invalid verse range in "${curBook.name} ${c}:${startV}-${endV}"`);
            break;
          }
          if (!pushRef({ b: curBook.id, book: curBook, c, v: startV, v2: endV, wholeChapter: false, label: `${curBook.name} ${c}:${startV}${endV > startV ? '-' + endV : ''}` })) break;
        }
        curChap = c2;
        lastHadVerse = true;
        continue;
      }

      // Case 2: Chapter + (':', '.', space, or any other non-range special char) + verse or verse-range: e.g. "3:16", "3.16-18", "3 16", "3/16"
      const mCV = /^(\d+)(?:\s*[^0-9\s;,\-–—]\s*|\s+)(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(rest);
      if (mCV) {
        const c = +mCV[1], v1 = +mCV[2], v2 = mCV[3] ? +mCV[3] : v1;
        if (!chList.includes(c)) {
          errors.push(`${curBook.name} has ${maxCh} chapters (got ${c})`);
          continue;
        }
        const maxV = verseCountFn ? (+verseCountFn(curBook.id, c) || 0) : 0;
        if (v1 < 1 || v2 < v1 || (maxV > 0 && (v1 > maxV || v2 > maxV))) {
          errors.push(`${curBook.name} ${c} has ${maxV} verses (got ${v1}${v2 !== v1 ? '-' + v2 : ''})`);
          continue;
        }
        pushRef({ b: curBook.id, book: curBook, c, v: v1, v2, wholeChapter: false, label: `${curBook.name} ${c}:${v1}${v2 > v1 ? '-' + v2 : ''}` });
        curChap = c;
        lastHadVerse = true;
        continue;
      }

      // Case 3: Number or range WITHOUT ':' or '.'
      // If we just saw a verse in the current chapter and no new book was given (e.g. "John 3:16, 18" or "John 3:16, 18-20"), treat as verse(s) in curChap.
      // Otherwise (e.g. "Ps 23" or "Gen 1-2" or "Ps 1, 23"), treat as whole chapter(s)!
      const mNum = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(rest);
      if (mNum) {
        const n1 = +mNum[1], n2 = mNum[2] ? +mNum[2] : n1;
        if (!mBk && lastHadVerse && curChap != null) {
          const maxV = verseCountFn ? (+verseCountFn(curBook.id, curChap) || 0) : 0;
          if (n1 < 1 || n2 < n1 || (maxV > 0 && (n1 > maxV || n2 > maxV))) {
            errors.push(`${curBook.name} ${curChap} has ${maxV} verses (got ${rest})`);
            continue;
          }
          pushRef({ b: curBook.id, book: curBook, c: curChap, v: n1, v2: n2, wholeChapter: false, label: `${curBook.name} ${curChap}:${n1}${n2 > n1 ? '-' + n2 : ''}` });
        } else {
          // Whole chapter(s)
          if (n2 < n1 || !chList.includes(n1) || !chList.includes(n2)) {
            errors.push(`${curBook.name} has ${maxCh} chapters (got ${rest})`);
            continue;
          }
          for (let c = n1; c <= n2; c++) {
            if (!chList.includes(c)) continue;
            const maxV = verseCountFn ? (+verseCountFn(curBook.id, c) || 0) : 0;
            if (!pushRef({ b: curBook.id, book: curBook, c, v: 1, v2: maxV || 999, wholeChapter: true, label: `${curBook.name} ${c}` })) break;
          }
          curChap = n2;
          lastHadVerse = false;
        }
        continue;
      }

      errors.push(`Could not understand "${tok}"`);
    }

    return { refs, errors, truncated };
  }

  /**
   * Extract the active comma/semicolon/newline-delimited segment around cursorPos
   * so multi-verse inputs can run live Spotlight suggestions on the segment being typed.
   */
  function extractActiveSegment(rawText, cursorPos) {
    const text = String(rawText || '');
    const pos = Math.max(0, Math.min(text.length, cursorPos == null ? text.length : +cursorPos));
    let segStart = 0;
    for (let i = pos - 1; i >= 0; i--) {
      if (text[i] === ',' || text[i] === ';' || text[i] === '\n' || text[i] === '\r') {
        segStart = i + 1;
        break;
      }
    }
    let segEnd = text.length;
    for (let i = pos; i < text.length; i++) {
      if (text[i] === ',' || text[i] === ';' || text[i] === '\n' || text[i] === '\r') {
        segEnd = i;
        break;
      }
    }
    const rawSeg = text.slice(segStart, segEnd);
    const leadMatch = /^\s*/.exec(rawSeg);
    const leadLen = leadMatch ? leadMatch[0].length : 0;
    const before = text.slice(0, segStart + leadLen);
    const after = text.slice(segEnd);
    const seg = rawSeg.slice(leadLen);
    const priorText = text.slice(0, segStart).replace(/[,;\r\n\s]+$/, '');
    const hasMultiple = /[;,\r\n]/.test(text);
    return { before, seg, after, segStart: segStart + leadLen, segEnd, priorText, hasMultiple };
  }

  /**
   * Live Spotlight state for multi-verse inputs (e.g. "deut 1.4, ps").
   * Keeps book/chapter/verse autocomplete active on the current segment while
   * validating completed prior segments without falsely flagging mid-typing input as invalid.
   */
  function parseMultiSpotlightState(rawText, cursorPos, navBooks, verseCountFn) {
    const info = extractActiveSegment(rawText, cursorPos);
    const prior = info.priorText
      ? parseMultiVerseRefs(info.priorText, navBooks, verseCountFn, 100)
      : { refs: [], errors: [], truncated: false };
    const lastRef = prior.refs.length ? prior.refs[prior.refs.length - 1] : null;
    const segTrim = info.seg.trim();

    if (!segTrim) {
      return {
        stage: 'idle',
        book: null,
        bookMatches: [],
        chapter: null,
        chapterMatches: [],
        verse: null,
        verseEnd: null,
        verseMatches: [],
        valid: prior.refs.length > 0 && prior.errors.length === 0,
        invalid: prior.errors.length > 0,
        reason: prior.errors[0] || '',
        normalized: prior.refs.length ? `${prior.refs.length} reference${prior.refs.length === 1 ? '' : 's'} ready` : '',
        segment: info,
        priorRefs: prior.refs,
        priorErrors: prior.errors,
        inheritedBook: false,
      };
    }

    // If the user started the new segment with a digit (e.g. "deut 1.4, 8" or "deut 1.4, 2:3")
    // and there is a valid prior book, inherit that book for Spotlight suggestions.
    let effectiveSeg = segTrim;
    let inheritedBook = false;
    if (/^\d/.test(segTrim) && lastRef && lastRef.book) {
      if (!/[:./\s]/.test(segTrim) && !lastRef.wholeChapter) {
        effectiveSeg = `${lastRef.book.name} ${lastRef.c}:${segTrim}`;
      } else {
        effectiveSeg = `${lastRef.book.name} ${segTrim}`;
      }
      inheritedBook = true;
    }

    const st = parseSpotlightState(effectiveSeg, navBooks, verseCountFn);
    const totalCount = prior.refs.length + (st.valid ? 1 : 0);
    const anyPriorErr = prior.errors.length > 0;
    return Object.assign({}, st, {
      valid: st.valid && !anyPriorErr,
      invalid: st.invalid || anyPriorErr,
      reason: st.invalid ? st.reason : (anyPriorErr ? prior.errors[0] : ''),
      normalized: st.valid && !anyPriorErr && prior.refs.length
        ? `${totalCount} references ready (${st.normalized})`
        : st.normalized,
      segment: info,
      priorRefs: prior.refs,
      priorErrors: prior.errors,
      inheritedBook,
    });
  }

  const api = { filterBooks, filterNumbers, parseSpotlightState, parseMultiVerseRefs, extractActiveSegment, parseMultiSpotlightState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TimotheosRefParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
