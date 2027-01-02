/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
// theWord verse markup -> HTML.  Works in the browser (window.TWRender) and in Node (module.exports).
// Supports verse.rule (toggle=, ot_only=1, nt_only=1, onsearch=1, regex_off=1) and tag.rule.
(function (root) {
  const NAMED_TOGGLES = { footnotes: 'footnotes', xrefs: 'footnotes', strong: 'strongs', strongs: 'strongs', morph: 'morph', woj: 'woj', added: 'added', headings: 'headings', cmts: 'footnotes' };

  function toggleOn(name, show) {
    if (!name) return true;
    const neg = name[0] === '^'; const n = neg ? name.slice(1) : name;
    const key = NAMED_TOGGLES[n.toLowerCase()];
    let on = key ? !!show[key] : (show.custom && n in show.custom ? !!show.custom[n] : true);
    return neg ? !on : on;
  }

  const ruleCache = new WeakMap();
  function compile(mod) {
    if (ruleCache.has(mod)) return ruleCache.get(mod);
    const out = [];
    const tagOut = [];
    for (const raw of mod.tagRules || (mod.props && mod.props._tagRules) || []) {
      if (raw && raw.re) { tagOut.push(raw); continue; }
      const args = parseQuoted(String(raw));
      if (args.length < 3) continue;
      let [prefix, pat, rep] = args;
      pat = pat.replace(/\(\?>/g, '(?:').replace(/([*+?}])\+/g, '$1');
      rep = rep.replace(/\\(\d)/g, '$$$1');
      let re = null;
      try { re = new RegExp(pat, 'gu'); } catch (e) { try { re = new RegExp(pat, 'g'); } catch (e2) { re = null; } }
      if (re) tagOut.push({ prefix, re, rep });
    }
    for (const raw of mod.rules || []) {
      if (raw && raw.re) { out.push(raw); continue; }
      const args = parseQuoted(String(raw));
      if (args.length < 2) continue;
      let [pat, rep, ...opts] = args;
      const o = opts.join(' ');
      const toggle = (o.match(/toggle=(\^?[\w]+)/) || [])[1] || null;
      const onsearch = /\bonsearch=1\b/.test(o);
      const otOnly = /\bot_only=1\b/.test(o);
      const ntOnly = /\bnt_only=1\b/.test(o);
      const regexOff = /\bregex_off=1\b/.test(o);
      const ci = /\bignorecase\b|\bi\b/.test(o) ? 'i' : '';
      if (regexOff) {
        pat = pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        rep = rep.replace(/\$/g, '$$$$');
      } else {
        pat = pat.replace(/\(\?>/g, '(?:').replace(/([*+?}])\+/g, '$1');
        rep = rep.replace(/\\(\d)/g, '$$$1');
      }
      let re = null;
      try { re = new RegExp(pat, 'g' + ci); } catch (e) { try { re = new RegExp(pat, 'gu' + ci); } catch (e2) { re = null; } }
      if (re) out.push({ re, rep, toggle, onsearch, otOnly, ntOnly, regexOff });
    }
    const res = { rules: out, tagRules: tagOut };
    ruleCache.set(mod, res);
    return res;
  }
  function parseQuoted(s) {
    const out = []; let i = 0;
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (i >= s.length) break;
      if (s[i] === '"') {
        let j = i + 1, b = '';
        while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { b += '"'; j += 2; continue; } break; } b += s[j++]; }
        out.push(b); i = j + 1;
      } else { let j = i; while (j < s.length && !/\s/.test(s[j])) j++; out.push(s.slice(i, j)); i = j; }
    }
    return out;
  }

  function attr(tag, name) {
    const m = new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|([^\\s>]+))', 'i').exec(tag);
    return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
  }
  const esc = s => String(s).replace(/&(?![#\w]+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /** parse href metadata like _STRONG_G976|_MORPH_N-NSF|_LEMMA_βίβλος|_NOLINK_ */
  function hrefMeta(href) {
    const meta = {}; let nolink = false; let target = [];
    for (const part of href.split('|')) {
      const m = /^_(STRONG\d?|MORPH\d?|LEMMA|ORIGWORD|LEMHOM)_(.*)$/.exec(part);
      if (m) { (meta[m[1]] = meta[m[1]] || []).push(m[2]); continue; }
      if (part === '_NOLINK_') { nolink = true; continue; }
      if (part === '_IGNORE_' || part === '_AUTODETECT_' || part === '') continue;
      target.push(part);
    }
    return { meta, nolink, target: target.join('|') };
  }

  function stripHeadingSpans(html) {
    let out = '', i = 0;
    const re = /<span\s+class="heading\b[^"]*"[^>]*>/g;
    let m;
    while ((m = re.exec(html))) {
      out += html.slice(i, m.index);
      let depth = 1, pos = m.index + m[0].length;
      const tagRe = /<\/?span\b[^>]*>/gi;
      tagRe.lastIndex = pos;
      let tm;
      while (depth > 0 && (tm = tagRe.exec(html))) {
        if (tm[0][1] === '/') depth--;
        else depth++;
        pos = tm.index + tm[0].length;
      }
      if (depth > 0) pos = html.length;
      i = pos;
      re.lastIndex = i;
    }
    return out + html.slice(i);
  }

  const parsePiTag = t => {
    if (t === '<Pi>') return 0;
    const m = /^<PI([0-7]?)$/.exec(t.slice(0, -1));
    return m && t.endsWith('>') ? (m[1] === '' ? 1 : +m[1]) : null;
  };
  const parsePfTag = t => {
    const m = /^<PF([0-7]?)$/.exec(t.slice(0, -1));
    return m && t.endsWith('>') ? (m[1] === '' ? 1 : +m[1]) : null;
  };
  const hasVisible = h => !!h.replace(/<[^>]*>/g, '').trim() || /class="(fn|xref|heading)/.test(h);

  function applyHtmlToggles(h, show) {
    if (!show.strongs) h = h.replace(/class="strong"/g, 'class="strong hide"');
    if (!show.morph) h = h.replace(/class="morph"/g, 'class="morph hide"');
    if (!show.woj) h = h.replace(/class="woj"/g, 'class="woj plain"');
    if (!show.added) h = h.replace(/class="added"/g, 'class="added plain"');
    if (!show.footnotes) h = h.replace(/<sup class="fn"[^>]*>[^<]*<\/sup>/g, '');
    if (!show.xrefs) h = h.replace(/<sup class="fn xref"[^>]*>[^<]*<\/sup>/g, '');
    if (!show.headings) h = stripHeadingSpans(h);
    return h;
  }

  function applyOwners(segs, owners) {
    if (!owners.length) return;
    for (const p of segs) {
      if (p.html) p.html = p.html.replace(/data-owner="(\d+)"/g, (m, i) => {
        const o = owners[+i]; const a = [];
        if (o.strong.length) a.push(`data-strong="${o.strong.join(' ')}"`);
        if (o.morph.length) a.push(`data-morph="${esc(o.morph.join(' '))}"`);
        if (o.lemma) a.push(`data-lemma="${esc(o.lemma)}"`);
        return a.join(' ');
      });
    }
  }

  function preprocessVerse(raw, mod, show, ctx) {
    let s = raw;
    const { rules, tagRules } = compile(mod || {});
    for (const tr of tagRules) {
      if (!tr.prefix || s.includes(tr.prefix)) { try { s = s.replace(tr.re, tr.rep); } catch (e) { /* bad tag.rule */ } }
    }
    const b = ctx.b || 0;
    const isOt = !b || b <= 39 || b >= 67;
    const isNt = !b || (b >= 40 && b <= 66);
    for (const r of rules) {
      if (r.onsearch && !r.toggle) continue; // search-only rule
      if (r.otOnly && !isOt) continue;
      if (r.ntOnly && !isNt) continue;
      if (toggleOn(r.toggle, show)) { try { s = s.replace(r.re, r.rep); } catch (e) { /* bad rule */ } }
    }
    return s.replace(/<_CM>/g, '');
  }

  // Inline tokens that may sit between <CL> and <PI*>/<PF*> (or end of verse) without forming visible text on the new line.
  const CL_INLINE_SKIP = /^(?:<\/?(?:FR|Fr|FI|Fi|FO|Fo|FU|Fu|wt|v|NB|Nb|ST|St|b|i|u|s|sup|sub|em|strong|small|big|rtl|ltr)>|<\/?(?:a|font|span)\b[^>]*>)$/i;
  function clStartsSegment(toks, idx) {
    for (let j = idx; j < toks.length; j++) {
      const tk = toks[j];
      if (tk[0] !== '<') { if (tk.trim()) return false; continue; }
      if (parsePiTag(tk) !== null || parsePfTag(tk) !== null) return true;
      if (/^<(?:CM|CI|CL|TS\d?|Ts|RF|RX)/i.test(tk)) return false;
      if (CL_INLINE_SKIP.test(tk)) continue;
      return false;
    }
    return true;
  }

  /** Split a pre-rendered <_HTML_> verse into paragraph/heading segments and trailing break metadata. */
  function parseHtmlVerse(h, show) {
    const segs = [];
    let cur = { kind: 'text', brk: null, pi: null, pf: null, html: '', afterHeading: false };
    const re = /<span\s+class="heading(?:\s+h([1-3]))?[^"]*"[^>]*>|<span\s+class="(?:pbr|para)(?:\s+(cm|ci|cl))?(?:\s+trail)?"(?:\s+data-pi="(\d+)")?(?:\s+data-pf="(\d+)")?\s*><\/span>/g;
    let pos = 0, m;
    while ((m = re.exec(h))) {
      cur.html += h.slice(pos, m.index);
      if (!m[0].includes('class="heading')) {
        const brk = m[2] || null;
        const pi = m[3] !== undefined ? +m[3] : null;
        const pf = m[4] !== undefined ? +m[4] : null;
        if (brk) {
          if (cur.brk || cur.pi !== null || cur.pf !== null || hasVisible(cur.html) || cur.afterHeading) segs.push(cur);
          cur = { kind: 'text', brk, pi, pf, html: '', afterHeading: false };
        } else {
          if (!hasVisible(cur.html)) {
            if (pi !== null) cur.pi = pi;
            if (pf !== null) cur.pf = pf;
          }
        }
        pos = m.index + m[0].length;
        re.lastIndex = pos;
      } else {
        const level = m[1] || '1';
        let depth = 1, end = m.index + m[0].length;
        const spanRe = /<\/?span\b[^>]*>/gi;
        spanRe.lastIndex = end;
        let sm;
        while (depth > 0 && (sm = spanRe.exec(h))) {
          if (sm[0][1] === '/') depth--;
          else depth++;
          if (depth === 0) {
            if (cur.brk || hasVisible(cur.html)) segs.push(cur);
            if (show.headings) segs.push({ kind: 'heading', level, html: h.slice(m.index + m[0].length, sm.index) });
            cur = { kind: 'text', brk: 'ci', pi: null, pf: null, html: '', afterHeading: !!show.headings };
            end = sm.index + sm[0].length;
            break;
          }
        }
        if (depth > 0) end = h.length;
        pos = end;
        re.lastIndex = pos;
      }
    }
    cur.html += h.slice(pos);
    segs.push(cur);
    return finalizeSegments(segs);
  }

  function finalizeSegments(rawSegs) {
    const segs = [];
    let trail = null;
    for (let i = 0; i < rawSegs.length; i++) {
      const s = rawSegs[i];
      if (s.kind === 'heading') { segs.push(s); continue; }
      if (hasVisible(s.html)) { segs.push(s); continue; }
      if (s.afterHeading && i + 1 < rawSegs.length && rawSegs[i + 1].kind === 'text') {
        rawSegs[i + 1].afterHeading = true;
      }
      if (i === rawSegs.length - 1 && (s.brk || s.pi !== null || s.pf !== null)) {
        trail = { brk: s.brk, pi: s.pi, pf: s.pf };
      } else if (i + 1 < rawSegs.length && rawSegs[i + 1].kind === 'text' && s.brk && !rawSegs[i + 1].brk) {
        rawSegs[i + 1].brk = s.brk;
      }
    }
    return { segs, trail };
  }

  /**
   * Parse a single verse into structural segments and any trailing paragraph/indent carry for the next verse.
   * @returns {{ segs: Array<Object>, trail: {brk:string|null, pi:number|null, pf:number|null}|null }}
   */
  function parseVerse(raw, mod, show, ctx = { fn: { n: 0 } }) {
    if (raw == null) return { segs: [], trail: null };
    if (!ctx.fn) ctx.fn = { n: 0 };
    if (raw.startsWith('<_HTML_>')) return parseHtmlVerse(applyHtmlToggles(raw.slice(8), show), show);

    const s = preprocessVerse(raw, mod, show, ctx);
    const toks = s.match(/<[^>]*>|[^<]+/g) || [];
    const segs = [{ kind: 'text', brk: null, pi: null, pf: null, html: '', afterHeading: false }];
    let cur = segs[0];
    const inline = [];
    const owners = []; let lastText = null;
    const emit = h => { cur.html += h; };
    const pushInline = (open, close) => { inline.push({ open, close }); emit(open); };
    const popInline = () => { const e = inline.pop(); if (e) emit(e.close); };
    const newSeg = (brk, afterHeading = false) => {
      for (let i = inline.length - 1; i >= 0; i--) emit(inline[i].close);
      cur = { kind: 'text', brk, pi: null, pf: null, html: '', afterHeading };
      segs.push(cur);
      for (const e of inline) emit(e.open);
      lastText = null;
    };
    const isSegStart = () => !cur.html.replace(/<[^>]*>/g, '').trim();
    const ownerFor = () => {
      if (!lastText || lastText.seg !== cur) return null;
      if (lastText.owner) return lastText.owner;
      const seg = cur.html.slice(lastText.start);
      const m = /(\S+)$/.exec(seg);
      if (!m) return null;
      const w = m[1].replace(/[,.;:!?·"“”'’)\]]+$/, '');
      if (!w) return null;
      const pos = cur.html.length - m[1].length;
      const o = { id: owners.length, strong: [], morph: [], lemma: null };
      owners.push(o);
      cur.html = cur.html.slice(0, pos) + `<span class="word" data-owner="${o.id}">` + w + '</span>' + m[1].slice(w.length);
      lastText.owner = o;
      return o;
    };

    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t[0] !== '<') { lastText = { start: cur.html.length, seg: cur }; emit(t); continue; }
      if (!/^<W[GHT]/i.test(t)) lastText = null;
      if (/^<RF\b/.test(t)) {
        let body = ''; k++;
        while (k < toks.length && toks[k] !== '<Rf>') body += toks[k++];
        if (show.footnotes) { const q = attr(t, 'q'); const n = ++ctx.fn.n; emit(`<sup class="fn"${q ? ` data-q="${esc(q)}"` : ''} data-note="${esc(body)}">${esc(q || n)}</sup>`); }
        continue;
      }
      if (/^<TS\d?>/.test(t)) {
        let body = ''; k++;
        while (k < toks.length && toks[k] !== '<Ts>') body += toks[k++];
        const level = (/^<TS(\d)/.exec(t) || [])[1] || '1';
        if (show.headings) {
          for (let i = inline.length - 1; i >= 0; i--) emit(inline[i].close);
          segs.push({ kind: 'heading', level, html: body.replace(/<[^>]*>/g, '') });
          cur = { kind: 'text', brk: 'ci', pi: null, pf: null, html: '', afterHeading: true };
          segs.push(cur);
          for (const e of inline) emit(e.open);
          lastText = null;
        }
        continue;
      }
      if (/^<R[Xx]\s/.test(t)) {
        const ref = t.slice(4, -1).trim().split(/\s+/)[0];
        if (show.footnotes) emit(`<sup class="xref" data-xref="${esc(ref)}">${esc(attr(t, 'q') || '+')}</sup>`);
        continue;
      }
      const sm = /^<W([GH])(\d+[a-z]?)([sx]?)>$/i.exec(t);
      if (sm) {
        const code = sm[1].toUpperCase() + sm[2];
        const flag = (sm[3] || '').toLowerCase();
        const ow = ownerFor(); if (ow) ow.strong.push(code);
        emit(`<sup class="strong${show.strongs ? '' : ' hide'}${flag ? ' strong-' + flag : ''}" data-strong="${code}">${code}</sup>`);
        lastText = lastText || null; continue;
      }
      if (/^<WT/.test(t)) {
        const code = (/^<WT([^\s>]+)/.exec(t) || [])[1] || '';
        const lemma = attr(t, 'l');
        const ow = ownerFor(); if (ow) { ow.morph.push(code); if (lemma && !ow.lemma) ow.lemma = lemma; }
        emit(`<sup class="morph${show.morph ? '' : ' hide'}" data-morph="${esc(code)}"${lemma ? ` data-lemma="${esc(lemma)}"` : ''}>${esc(code)}</sup>`);
        continue;
      }
      const paraOff = !!(show && show.paragraph === false);
      const emitSpace = () => {
        const plain = cur.html.replace(/<[^>]*>/g, '');
        if (plain && !/\s$/.test(plain)) emit(' ');
      };
      switch (t) {
        case '<FI>': pushInline(`<span class="added${show.added ? '' : ' plain'}">`, '</span>'); continue;
        case '<FR>': pushInline(`<span class="woj${show.woj ? '' : ' plain'}">`, '</span>'); continue;
        case '<FO>': pushInline('<span class="otq">', '</span>'); continue;
        case '<FU>': pushInline('<span class="u">', '</span>'); continue;
        case '<Fi>': case '<Fr>': case '<Fo>': case '<Fu>': popInline(); continue;
        case '<CL>': if (paraOff) emitSpace(); else if (clStartsSegment(toks, k + 1)) newSeg('cl'); else emit('<br>'); continue;
        case '<CM>': if (paraOff) emitSpace(); else newSeg('cm'); continue;
        case '<CI>': if (paraOff) emitSpace(); else newSeg('ci'); continue;
        case '<v>': pushInline('<span class="variant">', '</span>'); continue;
        case '</v>': popInline(); continue;
        case '<wt>': case '<Q>': case '<q>': case '<E>': case '<e>': case '<T>': case '<t>': case '<_MORPH_>':
        case '<NB>': case '<Nb>': case '<ST>': case '<St>': continue;
      }
      if (/^<(NB|ST)\s/.test(t)) {
        const tg = attr(t, 'toggle'); const close = t.startsWith('<NB') ? '<Nb>' : '<St>';
        if (tg && !toggleOn(tg, show)) { let depth = 0; k++; while (k < toks.length && !(toks[k] === close && depth === 0)) { if (toks[k].startsWith(t.slice(0, 3))) depth++; else if (toks[k] === close) depth--; k++; } }
        continue;
      }
      const piLvl = parsePiTag(t);
      if (piLvl !== null) { if (!paraOff && isSegStart()) cur.pi = piLvl; continue; }
      const pfLvl = parsePfTag(t);
      if (pfLvl !== null) { if (!paraOff && isSegStart()) cur.pf = pfLvl; continue; }
      if (/^<a\s/i.test(t)) {
        const href = attr(t, 'href') || '';
        const { meta, nolink, target } = hrefMeta(href);
        const data = [];
        const st = [].concat(meta.STRONG || [], meta.STRONG2 || [], meta.STRONG3 || [], meta.STRONG4 || [], meta.STRONG5 || [], meta.STRONG6 || []).filter(Boolean);
        const mo = [].concat(meta.MORPH || [], meta.MORPH2 || [], meta.MORPH3 || []).filter(Boolean);
        if (st.length) data.push(`data-strong="${esc(st.join(' '))}"`);
        if (mo.length) data.push(`data-morph="${esc(mo.join(' '))}"`);
        if (meta.LEMMA && meta.LEMMA[0]) data.push(`data-lemma="${esc(meta.LEMMA[0])}"`);
        if (nolink || !target) pushInline(`<span class="word"${data.length ? ' ' + data.join(' ') : ''}>`, '</span>');
        else pushInline(`<a class="link" data-href="${esc(target)}"${data.length ? ' ' + data.join(' ') : ''}>`, '</a>');
        continue;
      }
      if (/^<\/a>$/i.test(t)) { popInline(); continue; }
      if (/^<(b|i|u|s|sup|sub|em|strong|small|big)\b[^>]*>$/i.test(t)) { const n = /^<(\w+)/.exec(t)[1].toLowerCase(); pushInline(`<${n}>`, `</${n}>`); continue; }
      if (/^<\/(b|i|u|s|sup|sub|em|strong|small|big)>$/i.test(t)) { popInline(); continue; }
      if (/^<br\s*\/?>$/i.test(t)) { emit(paraOff ? ' ' : '<br>'); continue; }
      if (/^<p\b[^>]*>$/i.test(t)) { if (paraOff) emitSpace(); else newSeg('cm'); continue; }
      if (/^<\/p>$/i.test(t)) continue;
      if (/^<font\b/i.test(t)) {
        const color = attr(t, 'color'); const size = attr(t, 'size'); const face = attr(t, 'face');
        const st = [];
        if (color) st.push('color:' + (/^[0-9a-f]{6}$/i.test(color) ? '#' + color : color.replace(/[^#\w(),.\s]/g, '')));
        if (size) { const n = parseInt(size, 10) || 0; st.push('font-size:' + (size[0] === '+' ? 100 + 15 * n : size[0] === '-' ? 100 - 12 * Math.abs(n) : 100) + '%'); }
        if (face && !/^\[/.test(face)) st.push(`font-family:'${face.replace(/'/g, '')}'`);
        pushInline(`<span style="${st.join(';')}">`, '</span>'); continue;
      }
      if (/^<\/font>$/i.test(t)) { popInline(); continue; }
      if (/^<span\b/i.test(t)) { const st = attr(t, 'style') || ''; pushInline(`<span style="${esc(st.replace(/[^\w\s:;#%().,-]/g, ''))}">`, '</span>'); continue; }
      if (/^<\/span>$/i.test(t)) { popInline(); continue; }
      if (/^<(rtl|ltr)>$/i.test(t)) { pushInline(`<span dir="${t.slice(1, 4).toLowerCase()}">`, '</span>'); continue; }
      if (/^<\/(rtl|ltr)>$/i.test(t)) { popInline(); continue; }
    }
    for (let i = inline.length - 1; i >= 0; i--) emit(inline[i].close);
    applyOwners(segs, owners);
    return finalizeSegments(segs);
  }

  /** Render an entire chapter into cohesive .pblk paragraph containers + .phead headings per theWord paragraph rules. */
  function renderChapter(rows, mod, show, opts = {}) {
    const { col = 0, curV = 0, b = 0, vnPos = 'inline', chapDrop = null } = opts;
    const paraOff = !!(show && show.paragraph === false);
    const ctx = { fn: { n: 0 }, b };
    let openBlk = null;
    let pending = { brk: 'first', pi: 0, pf: 0, afterHeading: false };
    let out = '';

    const flushBlk = () => {
      if (!openBlk || !openBlk.pieces.length) { openBlk = null; return; }
      const cls = openBlk.cls ? ' ' + openBlk.cls : '';
      const st = [];
      if (openBlk.pi > 0) st.push(`--pi:${openBlk.pi}`);
      if (openBlk.pf > 0) st.push(`--pf:${openBlk.pf}`);
      out += `<div class="pblk${cls}" data-pi="${openBlk.pi}"${openBlk.pf ? ` data-pf="${openBlk.pf}"` : ''}${st.length ? ` style="${st.join(';')}"` : ''}>${openBlk.pieces.join(' ')}</div>`;
      openBlk = null;
    };

    for (const row of rows) {
      const vnum = (typeof chapDrop === 'function' ? chapDrop(row.v) : '') || (vnPos === 'hidden' ? '' : `<sup class="vnum">${row.v === 0 ? '¶' : row.v}</sup>`);
      let vnumPlaced = false;
      const { segs, trail } = parseVerse(row.cells[0], mod, show, ctx);

      for (const seg of segs) {
        if (seg.kind === 'heading') {
          flushBlk();
          out += `<div class="phead" data-v="${row.v}"><span class="heading h${seg.level}">${seg.html}</span></div>`;
          pending = { brk: 'ci', pi: 0, pf: 0, afterHeading: true };
          continue;
        }
        if (seg.brk) {
          const prevPi = openBlk ? openBlk.pi : (pending ? pending.pi : 0);
          flushBlk();
          let cls = seg.brk;
          if ((pending && pending.afterHeading) || seg.afterHeading) cls = 'ci';
          else if (pending && (pending.brk === 'cm' || seg.brk === 'cm')) cls = 'cm';
          const pi = seg.brk === 'cl' ? (seg.pi !== null ? seg.pi : prevPi) : (seg.pi !== null ? seg.pi : 0);
          const pf = seg.pf !== null ? seg.pf : 0;
          pending = null;
          openBlk = { cls, pi, pf, pieces: [] };
        } else if (pending) {
          const pi = seg.pi !== null ? seg.pi : pending.pi;
          const pf = seg.pf !== null ? seg.pf : pending.pf;
          const cls = pending.afterHeading ? 'ci' : (pending.brk === 'first' ? '' : pending.brk);
          openBlk = { cls, pi, pf, pieces: [] };
          pending = null;
        } else if (!openBlk) {
          openBlk = { cls: '', pi: seg.pi || 0, pf: seg.pf || 0, pieces: [] };
        }
        openBlk.pieces.push(`<span class="pv${row.v === curV ? ' sel' : ''}" data-v="${row.v}" data-col="${col}">${!vnumPlaced ? vnum : ''}${seg.html}</span>`);
        vnumPlaced = true;
      }

      if (trail) {
        const prevPi = openBlk ? openBlk.pi : (pending ? pending.pi : 0);
        flushBlk();
        if (trail.brk === 'cl') {
          pending = { brk: 'cl', pi: trail.pi !== null ? trail.pi : prevPi, pf: trail.pf !== null ? trail.pf : 0, afterHeading: false };
        } else if (pending) {
          pending = {
            brk: (pending.brk === 'cm' || trail.brk === 'cm') ? 'cm' : (trail.brk || pending.brk),
            pi: trail.pi !== null ? trail.pi : pending.pi,
            pf: trail.pf !== null ? trail.pf : pending.pf,
            afterHeading: pending.afterHeading && !segs.length,
          };
        } else {
          pending = { brk: trail.brk || 'ci', pi: trail.pi !== null ? trail.pi : 0, pf: trail.pf !== null ? trail.pf : 0, afterHeading: false };
        }
      } else if (paraOff && openBlk) {
        flushBlk();
        pending = { brk: 'ci', pi: 0, pf: 0, afterHeading: false };
      }
    }
    flushBlk();
    return out;
  }

  /**
   * @param raw  verse text
   * @param mod  {rules:[...], tagRules:[...]}
   * @param show {strongs, morph, footnotes, headings, woj, added, custom:{}}
   * @param ctx  {fn:{n}, b?:number, carry?:object|null}  shared footnote counter, book id, optional inter-verse carry
   */
  function render(raw, mod, show, ctx = { fn: { n: 0 } }) {
    if (raw == null) return '';
    if (!ctx.fn) ctx.fn = { n: 0 };
    const trackCarry = Object.prototype.hasOwnProperty.call(ctx, 'carry');
    const incoming = trackCarry ? ctx.carry : null;
    if (trackCarry) ctx.carry = null;

    if (raw.startsWith('<_HTML_>')) { // e-Sword / USFM / USFX / book-module text: already HTML; apply the view toggles
      const h = applyHtmlToggles(raw.slice(8), show);
      if (/(?:data-pi=|class="pbr\s+cl\b)/.test(h) || (trackCarry && incoming && incoming.piLvl > 0)) {
        const { segs, trail } = parseHtmlVerse(h, show);
        let out = '';
        let openPi = (trackCarry && incoming && incoming.piLvl > 0) ? incoming.piLvl : 0;
        let firstText = true;
        for (let idx = 0; idx < segs.length; idx++) {
          const seg = segs[idx];
          if (seg.kind === 'heading') {
            out += `<span class="heading h${seg.level}">${seg.html}</span>`;
            openPi = 0;
            continue;
          }
          let piLvl = 0;
          if (seg.brk) {
            piLvl = seg.brk === 'cl' ? (seg.pi !== null ? seg.pi : openPi) : (seg.pi !== null ? seg.pi : 0);
          } else if (seg.pi !== null) {
            piLvl = seg.pi;
          } else {
            piLvl = openPi;
          }
          const pfLvl = seg.pf !== null ? seg.pf : 0;
          const hasBreak = !firstText && !!seg.brk && !/<span class="heading[^"]*">[^<]*<\/span>$/.test(out);
          const brkCls = seg.brk === 'cl' ? 'ci' : seg.brk;
          if (piLvl > 0) {
            const cls = `piblk${firstText ? ' first' : ''}${hasBreak ? ' ' + brkCls : ''}`;
            const st = `--pi:${piLvl}${pfLvl ? `;--pf:${pfLvl}` : ''}`;
            out += `<span class="${cls}" data-pi="${piLvl}" style="${st}">${seg.html}</span>`;
          } else {
            if (hasBreak) out += `<span class="pbr ${brkCls}"></span>`;
            out += seg.html;
          }
          openPi = piLvl;
          firstText = false;
        }
        if (trail && (trail.brk === 'cm' || trail.brk === 'ci' || trail.brk === 'cl')) {
          const tCls = trail.brk === 'cl' ? 'ci' : trail.brk;
          out += `<span class="pbr ${tCls} trail"></span>`;
          if (trackCarry) {
            const nextPi = trail.brk === 'cl' ? (trail.pi !== null ? trail.pi : openPi) : (trail.pi !== null ? trail.pi : 0);
            ctx.carry = nextPi > 0 || (trail.pf || 0) > 0 ? { brk: true, piLvl: nextPi, pfLvl: trail.pf || 0 } : null;
          }
        } else if (trackCarry && openPi > 0) {
          ctx.carry = { brk: false, piLvl: openPi, pfLvl: 0 };
        }
        return out;
      }
      return h;
    }
    const s = preprocessVerse(raw, mod, show, ctx);

    const toks = s.match(/<[^>]*>|[^<]+/g) || [];
    // paragraphs: [{cls, pi, pf, piLvl, pfLvl, hasPi, hasPf, html}]
    const paras = [{ cls: 'first', pi: null, pf: null, piLvl: null, pfLvl: null, hasPi: false, hasPf: false, html: '' }];
    let cur = paras[0];
    const inline = []; // open inline elements: {open, close}
    const owners = []; let lastText = null;
    const emit = h => { cur.html += h; };
    const pushInline = (open, close) => { inline.push({ open, close }); emit(open); };
    const popInline = () => { const e = inline.pop(); if (e) emit(e.close); };
    const newPara = cls => {
      for (let i = inline.length - 1; i >= 0; i--) emit(inline[i].close);
      cur = { cls, pi: null, pf: null, piLvl: null, pfLvl: null, hasPi: false, hasPf: false, html: '' }; paras.push(cur);
      for (const e of inline) emit(e.open);
      lastText = null;
    };
    const ownerFor = () => {
      if (!lastText || lastText.para !== cur) return null;
      if (lastText.owner) return lastText.owner;
      const seg = cur.html.slice(lastText.start);
      const m = /(\S+)$/.exec(seg);
      if (!m) return null;
      const w = m[1].replace(/[,.;:!?·"“”'’)\]]+$/, '');
      if (!w) return null;
      const pos = cur.html.length - m[1].length;
      const o = { id: owners.length, strong: [], morph: [], lemma: null };
      owners.push(o);
      cur.html = cur.html.slice(0, pos) + `<span class="word" data-owner="${o.id}">` + w + '</span>' + m[1].slice(w.length);
      lastText.owner = o;
      return o;
    };

    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t[0] !== '<') { lastText = { start: cur.html.length, para: cur }; emit(t); continue; }
      if (!/^<W[GHT]/i.test(t)) lastText = null;
      if (/^<RF\b/.test(t)) {
        let body = ''; k++;
        while (k < toks.length && toks[k] !== '<Rf>') body += toks[k++];
        if (show.footnotes) { const q = attr(t, 'q'); const n = ++ctx.fn.n; emit(`<sup class="fn"${q ? ` data-q="${esc(q)}"` : ''} data-note="${esc(body)}">${esc(q || n)}</sup>`); }
        continue;
      }
      if (/^<TS\d?>/.test(t)) {
        let body = ''; k++;
        while (k < toks.length && toks[k] !== '<Ts>') body += toks[k++];
        const lvl = (/^<TS(\d)/.exec(t) || [])[1] || '1';
        if (show.headings) { if (cur.html.replace(/<[^>]*>/g, '').trim()) newPara('ci'); emit(`<span class="heading h${lvl}">${body.replace(/<[^>]*>/g, '')}</span>`); newPara('ci'); }
        continue;
      }
      if (/^<R[Xx]\s/.test(t)) {
        const ref = t.slice(4, -1).trim().split(/\s+/)[0];
        if (show.footnotes) emit(`<sup class="xref" data-xref="${esc(ref)}">${esc(attr(t, 'q') || '+')}</sup>`);
        continue;
      }
      const sm = /^<W([GH])(\d+[a-z]?)([sx]?)>$/i.exec(t);
      if (sm) {
        const code = sm[1].toUpperCase() + sm[2];
        const flag = (sm[3] || '').toLowerCase();
        const ow = ownerFor(); if (ow) ow.strong.push(code);
        emit(`<sup class="strong${show.strongs ? '' : ' hide'}${flag ? ' strong-' + flag : ''}" data-strong="${code}">${code}</sup>`);
        lastText = lastText || null; continue;
      }
      if (/^<WT/.test(t)) {
        const code = (/^<WT([^\s>]+)/.exec(t) || [])[1] || '';
        const lemma = attr(t, 'l');
        const ow = ownerFor(); if (ow) { ow.morph.push(code); if (lemma && !ow.lemma) ow.lemma = lemma; }
        emit(`<sup class="morph${show.morph ? '' : ' hide'}" data-morph="${esc(code)}"${lemma ? ` data-lemma="${esc(lemma)}"` : ''}>${esc(code)}</sup>`);
        continue;
      }
      const paraOff = !!(show && show.paragraph === false);
      const emitSpace = () => {
        const plain = cur.html.replace(/<[^>]*>/g, '');
        if (plain && !/\s$/.test(plain)) emit(' ');
      };
      switch (t) {
        case '<FI>': pushInline(`<span class="added${show.added ? '' : ' plain'}">`, '</span>'); continue;
        case '<FR>': pushInline(`<span class="woj${show.woj ? '' : ' plain'}">`, '</span>'); continue;
        case '<FO>': pushInline('<span class="otq">', '</span>'); continue;
        case '<FU>': pushInline('<span class="u">', '</span>'); continue;
        case '<Fi>': case '<Fr>': case '<Fo>': case '<Fu>': popInline(); continue;
        case '<CL>': {
          if (paraOff) { emitSpace(); continue; }
          cur.lpf = 0;
          // Inside .piblk the block margin already supplies cur.pi, so a plain <br> avoids double-indenting <CL> lines.
          const clInd = cur.piLvl > 0 ? 0 : (cur.pi || 0);
          emit('<br>' + (clInd ? `<span class="pind" style="width:${clInd}px"></span>` : ''));
          continue;
        }
        case '<CM>': if (paraOff) emitSpace(); else newPara('cm'); continue;
        case '<CI>': if (paraOff) emitSpace(); else newPara('ci'); continue;
        case '<v>': pushInline('<span class="variant">', '</span>'); continue;
        case '</v>': popInline(); continue;
        case '<wt>': case '<Q>': case '<q>': case '<E>': case '<e>': case '<T>': case '<t>': case '<_MORPH_>':
        case '<NB>': case '<Nb>': case '<ST>': case '<St>': continue;
      }
      // switchable text: <NB toggle=name>…<Nb>, <ST toggle=name>…<St> – hidden while the module's switch is off
      if (/^<(NB|ST)\s/.test(t)) {
        const tg = attr(t, 'toggle'); const close = t.startsWith('<NB') ? '<Nb>' : '<St>';
        if (tg && !toggleOn(tg, show)) { let depth = 0; k++; while (k < toks.length && !(toks[k] === close && depth === 0)) { if (toks[k].startsWith(t.slice(0, 3))) depth++; else if (toks[k] === close) depth--; k++; } }
        continue;
      }
      // <PI>/<PF> (case-sensitive): left indent / first-line indent at verse start or right after <CL>/<CM>/<CI>.
      const lineStart = () => !cur.html.replace(/<[^>]*>/g, '').trim() || /<br>(<span class="pind"[^>]*><\/span>)?$/.test(cur.html);
      const indentLine = () => {
        if (!cur.html.replace(/<[^>]*>/g, '').trim()) return;
        const basePi = cur.piLvl > 0 ? Math.max(0, (cur.pi || 0) - (20 + 20 * cur.piLvl)) : (cur.pi || 0);
        const w = basePi + (cur.lpf || 0);
        cur.html = cur.html.replace(/(<br>)(<span class="pind"[^>]*><\/span>)?$/, (x, br) => br + (w ? `<span class="pind" style="width:${w}px"></span>` : ''));
      };
      const piLvl = parsePiTag(t);
      if (piLvl !== null) {
        if (lineStart()) {
          cur.pi = piLvl ? 20 + 20 * piLvl : 0;
          if (cur.html.replace(/<[^>]*>/g, '').trim()) indentLine();
          else { cur.spi = cur.pi; cur.piLvl = piLvl; cur.hasPi = true; }
        }
        continue;
      }
      const pfLvl = parsePfTag(t);
      if (pfLvl !== null) {
        if (lineStart()) {
          if (cur.html.replace(/<[^>]*>/g, '').trim()) { cur.lpf = 20 * pfLvl; indentLine(); }
          else { cur.pf = 20 * pfLvl; cur.pfLvl = pfLvl; cur.hasPf = true; }
        }
        continue;
      }
      if (/^<a\s/i.test(t)) {
        const href = attr(t, 'href') || '';
        const { meta, nolink, target } = hrefMeta(href);
        const data = [];
        const st = [].concat(meta.STRONG || [], meta.STRONG2 || [], meta.STRONG3 || [], meta.STRONG4 || [], meta.STRONG5 || [], meta.STRONG6 || []).filter(Boolean);
        const mo = [].concat(meta.MORPH || [], meta.MORPH2 || [], meta.MORPH3 || []).filter(Boolean);
        if (st.length) data.push(`data-strong="${esc(st.join(' '))}"`);
        if (mo.length) data.push(`data-morph="${esc(mo.join(' '))}"`);
        if (meta.LEMMA && meta.LEMMA[0]) data.push(`data-lemma="${esc(meta.LEMMA[0])}"`);
        if (nolink || !target) pushInline(`<span class="word"${data.length ? ' ' + data.join(' ') : ''}>`, '</span>');
        else pushInline(`<a class="link" data-href="${esc(target)}"${data.length ? ' ' + data.join(' ') : ''}>`, '</a>');
        continue;
      }
      if (/^<\/a>$/i.test(t)) { popInline(); continue; }
      if (/^<(b|i|u|s|sup|sub|em|strong|small|big)\b[^>]*>$/i.test(t)) { const n = /^<(\w+)/.exec(t)[1].toLowerCase(); pushInline(`<${n}>`, `</${n}>`); continue; }
      if (/^<\/(b|i|u|s|sup|sub|em|strong|small|big)>$/i.test(t)) { popInline(); continue; }
      if (/^<br\s*\/?>$/i.test(t)) { emit('<br>'); continue; }
      if (/^<p\b[^>]*>$/i.test(t)) { newPara('cm'); continue; }
      if (/^<\/p>$/i.test(t)) continue;
      if (/^<font\b/i.test(t)) {
        const color = attr(t, 'color'); const size = attr(t, 'size'); const face = attr(t, 'face');
        const st = [];
        if (color) st.push('color:' + (/^[0-9a-f]{6}$/i.test(color) ? '#' + color : color.replace(/[^#\w(),.\s]/g, '')));
        if (size) { const n = parseInt(size, 10) || 0; st.push('font-size:' + (size[0] === '+' ? 100 + 15 * n : size[0] === '-' ? 100 - 12 * Math.abs(n) : 100) + '%'); }
        if (face && !/^\[/.test(face)) st.push(`font-family:'${face.replace(/'/g, '')}'`);
        pushInline(`<span style="${st.join(';')}">`, '</span>'); continue;
      }
      if (/^<\/font>$/i.test(t)) { popInline(); continue; }
      if (/^<span\b/i.test(t)) { const st = attr(t, 'style') || ''; pushInline(`<span style="${esc(st.replace(/[^\w\s:;#%().,-]/g, ''))}">`, '</span>'); continue; }
      if (/^<\/span>$/i.test(t)) { popInline(); continue; }
      if (/^<(rtl|ltr)>$/i.test(t)) { pushInline(`<span dir="${t.slice(1, 4).toLowerCase()}">`, '</span>'); continue; }
      if (/^<\/(rtl|ltr)>$/i.test(t)) { popInline(); continue; }
      // unknown theWord tag: ignore
    }
    for (let i = inline.length - 1; i >= 0; i--) emit(inline[i].close);

    if (incoming && hasVisible(paras[0].html)) {
      if (!paras[0].hasPi && incoming.piLvl > 0) {
        paras[0].piLvl = incoming.piLvl;
        paras[0].spi = 20 + 20 * incoming.piLvl;
      }
      if (!paras[0].hasPf && incoming.brk && incoming.pfLvl > 0) {
        paras[0].pfLvl = incoming.pfLvl;
        paras[0].pf = 20 * incoming.pfLvl;
      }
    }

    let out = '';
    // the text stays inline: a paragraph tag leaves an empty break mark (.pbr) and an indent leaves a spacer (.pind), so a
    // paragraph begun inside one verse goes on through the next verses until the module's next <CM>/<CI> (or <CL>, a <br>)
    for (let idx = 0; idx < paras.length; idx++) {
      const p = paras[idx];
      const isEmpty = !p.html.replace(/<[^>]*>/g, '').trim() && !/class="(fn|xref|heading)/.test(p.html);
      if (isEmpty) {
        if (idx === paras.length - 1 && (p.cls === 'cm' || p.cls === 'ci')) {
          if (idx > 0) out += `<span class="pbr ${p.cls} trail"></span>`;
          if (trackCarry && (p.piLvl > 0 || p.pfLvl > 0)) ctx.carry = { brk: true, piLvl: p.piLvl || 0, pfLvl: p.pfLvl || 0 };
        }
        continue;
      }
      const hasBreak = p !== paras[0] && !/^<span class="heading/.test(p.html) && !/<span class="heading[^"]*">[^<]*<\/span>$/.test(out);
      if (p.piLvl > 0) {
        const cls = `piblk${p === paras[0] ? ' first' : ''}${hasBreak ? ' ' + p.cls : ''}`;
        const st = `--pi:${p.piLvl}${p.pfLvl ? `;--pf:${p.pfLvl}` : ''}`;
        out += `<span class="${cls}" data-pi="${p.piLvl}" style="${st}">${p.html}</span>`;
      } else {
        if (hasBreak) out += `<span class="pbr ${p.cls}"></span>`;
        const ind = (p.spi || 0) + (p.pf || 0);
        if (ind) out += `<span class="pind${p === paras[0] ? ' first' : ''}" style="width:${ind}px"></span>`;
        out += p.html;
      }
      if (trackCarry && idx === paras.length - 1 && p.piLvl > 0) {
        ctx.carry = { brk: false, piLvl: p.piLvl, pfLvl: 0 };
      }
    }
    if (owners.length) out = out.replace(/data-owner="(\d+)"/g, (m, i) => {
      const o = owners[+i]; const a = [];
      if (o.strong.length) a.push(`data-strong="${o.strong.join(' ')}"`);
      if (o.morph.length) a.push(`data-morph="${esc(o.morph.join(' '))}"`);
      if (o.lemma) a.push(`data-lemma="${esc(o.lemma)}"`);
      return a.join(' ');
    });
    return out;
  }

  /** the module's own switches: toggle names in its rules that are not the standard ones */
  function customToggles(mod) {
    const out = new Set();
    const { rules } = compile(mod || {});
    for (const r of rules) {
      for (const t of [r.toggle, ...(String(r.rep).match(/toggle\s*=\s*"?\^?[\w]+/g) || []).map(x => x.replace(/^toggle\s*=\s*"?/, ''))]) { if (!t) continue; const n = t.replace(/^\^/, ''); if (!NAMED_TOGGLES[n.toLowerCase()]) out.add(n); }
    }
    return [...out];
  }
  const api = { render, parseVerse, renderChapter, hrefMeta, toggleOn, customToggles, compile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TWRender = api;
})(typeof window !== 'undefined' ? window : globalThis);
