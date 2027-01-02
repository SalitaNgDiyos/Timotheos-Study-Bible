/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* Reading aloud: a Bible view (verse by verse, the verse being read is marked, on into the next chapter) and
 * the open Library topic. The voices are the ones the system offers (Windows, Android) through the web engine.
 * Options → Read aloud: the language and voice, volume, pitch and tempo, and what happens at the end of a chapter:
 * read on to the end of the Bible, repeat the chapter, or repeat a verse range. */
/* global state, save, esc, api, go, refName, TimotheosModules, TimotheosStudy, TimotheosOptions, TimotheosIcons, refOfView, views, paneTexts, setActiveView, sameMove, TWRender */
(function () {
  const LANG = { eng: 'en', en: 'en', tgl: 'fil', tl: 'fil', fil: 'fil', ceb: 'ceb', ilo: 'ilo', spa: 'es', es: 'es', por: 'pt', fre: 'fr', fra: 'fr', fr: 'fr', ger: 'de', deu: 'de', de: 'de', ita: 'it', dut: 'nl', nld: 'nl', grc: 'el', gre: 'el', ell: 'el', el: 'el', heb: 'he', hbo: 'he', he: 'he', rus: 'ru', chi: 'zh', zho: 'zh', kor: 'ko', jpn: 'ja', ind: 'id', may: 'ms', msa: 'ms', vie: 'vi', tha: 'th', ara: 'ar', lat: 'la' };
  const NAMES = { en: 'English', fil: 'Filipino / Tagalog', ceb: 'Cebuano', ilo: 'Ilocano', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', nl: 'Dutch', el: 'Greek', he: 'Hebrew', ru: 'Russian', zh: 'Chinese', ko: 'Korean', ja: 'Japanese', id: 'Indonesian', ms: 'Malay', vi: 'Vietnamese', th: 'Thai', ar: 'Arabic', la: 'Latin' };
  const langOf = code => { const c = String(code || 'eng').toLowerCase().trim(); return LANG[c] || c.slice(0, 2) || 'en'; };
  const sameLang = (vl, l) => { const v = String(vl).toLowerCase().replace('_', '-'); return v === l || v.startsWith(l + '-') || (l === 'fil' && /^(tl|fil)\b/.test(v)); };
  const DEF = { voices: {}, lang: '', volume: 1, pitch: 1, rate: 1, mode: 'bible', from: null, to: null };
  const cfg = () => (state.settings.tts = Object.assign({}, DEF, state.settings.tts || {}, { voices: Object.assign({}, (state.settings.tts || {}).voices || {}) }));
  const store = c => save({ tts: c || cfg() });
  const flash = m => TimotheosStudy.flash(m);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const isLinuxHost = () => !!(window.TimotheosHost && window.TimotheosHost.linuxTts && window.api && api.ttsVoices && api.ttsSpeak && api.ttsStop);
  const hasPiperHost = () => !!(window.TimotheosHost && (window.TimotheosHost.piperTts || window.TimotheosHost.linuxTts) && window.api && api.ttsVoices && api.ttsSpeak && api.ttsStop);
  const haveWeb = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
  const have = () => hasPiperHost() || haveWeb();
  let linuxCache = null;

  function compactVoices(list) {
    if (!Array.isArray(list) || list.length <= 400) return list || [];
    const chosen = new Set(Object.values((cfg().voices) || {}).filter(Boolean));
    const out = list.filter(v => chosen.has(v.voiceURI) || !String(v.name || '').includes('+') || /\+(female1|male1)$/i.test(v.name || '') || /natural|neural|online/i.test(v.name || ''));
    return out.length ? out : list.slice(0, 300);
  }

  async function voices() {
    let nativeList = [];
    if (hasPiperHost()) {
      if (!linuxCache || !linuxCache.length) {
        const res = await api.ttsVoices().catch(() => []);
        linuxCache = Array.isArray(res) ? res : (res && Array.isArray(res.voices) ? res.voices : []);
      }
      nativeList = Array.isArray(linuxCache) ? linuxCache : [];
      if (isLinuxHost()) return nativeList.filter(v => v && (v.backend === 'piper' || v.backend === 'spd-say'));
    }
    if (!haveWeb()) return nativeList;
    let v = speechSynthesis.getVoices();
    if (!v.length) {
      await new Promise(r => { const t = setTimeout(r, isLinuxHost() ? 1000 : 3000); speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); r(); }, { once: true }); });
      v = speechSynthesis.getVoices();
    }
    const webList = compactVoices(v);
    return nativeList.length ? [...nativeList, ...webList] : webList;
  }
  async function voiceFor(lang) {
    const all = await voices(); const want = cfg().voices[lang];
    if (want) { const v = all.find(x => x.voiceURI === want); if (v) return v; }
    const same = all.filter(v => sameLang(v.lang, lang));
    return same.find(v => /natural|neural|online/i.test(v.name)) || same.find(v => v.localService) || same[0] || (lang === 'en' ? all[0] || null : null);
  }

  /* ---- one reading at a time: run is a ticket, stop() cancels it ---- */
  let run = 0, busy = false, ctl = { paused: false, jump: 0, target: null }, desk = null;
  const alive = my => my === run && busy;
  function marks(on) { if (!on) document.querySelectorAll('.speaking').forEach(e => e.classList.remove('speaking')); }
  function scrollQuiet(el) {
    if (!el || !el.isConnected) return;
    const box = el.closest && el.closest('.bvtext');
    if (box) box._prog = Date.now() + 900;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function cancelSpeech() {
    if (hasPiperHost() && api.ttsStop) api.ttsStop().catch(() => {});
    if (window.TimotheosTv && TimotheosTv.stopAudio) TimotheosTv.stopAudio();
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) { /* none */ }
  }
  function stop() {
    run++; busy = false; desk = null; ctl = { paused: false, jump: 0, target: null };
    if (barRO) { try { barRO.disconnect(); } catch (_) {} barRO = null; }
    barHost = null;
    if (ns) { ns = null; nativeCall('stop'); }
    cancelSpeech();
    marks(false); document.querySelectorAll('.ttsbtn.on').forEach(e => e.classList.remove('on'));
    const b = document.getElementById('ttsbar'); if (b) b.classList.add('hidden');
    document.querySelectorAll('[data-ttsgo]').forEach(x => x.classList.remove('on'));
    emit('');
  }
  let lastLabel = '';
  function emit(label) { if (label != null) lastLabel = label; document.documentElement.classList.toggle('tts-on', busy); window.dispatchEvent(new CustomEvent('tw-tts', { detail: { busy, paused: ctl.paused, label: lastLabel } })); }
  function sayOne(text, v) {
    const c = cfg();
    if (window.TimotheosTv && TimotheosTv.shouldRouteAudio && TimotheosTv.shouldRouteAudio()) {
      return TimotheosTv.playVerseAudio(text, v, c);
    }
    if (v && v.backend && hasPiperHost()) {
      return new Promise(res => {
        let settled = false;
        const done = () => { if (settled) return; settled = true; clearTimeout(wd); res(); };
        const limit = Math.max(15000, Math.min(90000, Math.round(text.length * 160 / (c.rate || 1))));
        const wd = setTimeout(() => { cancelSpeech(); done(); }, limit);
        api.ttsSpeak({
          text,
          voiceURI: v.voiceURI,
          rawVoice: v.rawVoice || v.name,
          backend: v.backend,
          lang: v.lang,
          rate: c.rate || 1,
          pitch: c.pitch || 1,
          volume: c.volume == null ? 1 : c.volume
        }).then(r => {
          if (r && r.ok === false && !r.canceled && busy && !ctl.paused && !ctl.jump && !ctl.target) {
            flash(r.error || 'Could not start speech output');
            stop();
          }
          done();
        }, () => done());
      });
    }
    if (!haveWeb()) return Promise.resolve();
    return new Promise(res => {
      let settled = false;
      const done = () => { if (settled) return; settled = true; clearTimeout(wd); res(); };
      const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang;
      u.rate = c.rate || 1; u.pitch = c.pitch || 1; u.volume = c.volume == null ? 1 : c.volume;
      const limit = Math.max(15000, Math.min(90000, Math.round(text.length * 160 / (u.rate || 1))));
      const wd = setTimeout(() => { cancelSpeech(); done(); }, limit);
      u.onend = done; u.onerror = done; speechSynthesis.speak(u);
    });
  }
  function chunks(t) {
    const lim = nat() ? 180 : 280;
    const clean = String(t || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= lim) return clean ? [clean] : [];
    const out = []; let cur = '';
    const flush = () => { const s = cur.trim(); if (s) out.push(s); cur = ''; };
    const splitWords = str => {
      const words = str.trim().split(/\s+/).filter(Boolean);
      const res = []; let buf = '';
      for (const word of words) {
        if (buf && (buf.length + 1 + word.length) > lim) { res.push(buf); buf = word; }
        else buf = buf ? (buf + ' ' + word) : word;
      }
      if (buf) res.push(buf);
      return res;
    };
    const small = [];
    for (const sen of clean.match(/[^.!?;:]+[.!?;:]*\s*/g) || [clean]) {
      if (sen.trim().length <= lim) { small.push(sen); continue; }
      let part = '';
      for (const w of sen.match(/[^,]+,?\s*/g) || [sen]) {
        if ((part + w).trim().length > lim && part.trim()) { small.push(part); part = ''; }
        if (w.trim().length > lim) { for (const seg of splitWords(w)) small.push(seg + ' '); }
        else part += w;
      }
      if (part.trim()) small.push(part);
    }
    for (const x of small) { if ((cur + x).trim().length > lim && cur.trim()) flush(); cur += x; }
    flush(); return out;
  }
  const ic = n => (window.TimotheosIcons ? TimotheosIcons.icon(n, 22) : '');
  const SVG = { play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>', pause: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>', stop: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 6h12v12H6z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>', next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M16 5h2v14h-2zM4 5l11 7L4 19z"/></svg>' };
  let barHost = null, barRO = null;
  function setBarHost(el) {
    const next = el && el.closest ? (el.closest('.dgroup') || el.closest('.dpanel') || el.closest('.bv')) : null;
    if (next === barHost) return;
    if (barRO) { try { barRO.disconnect(); } catch (_) {} barRO = null; }
    barHost = next;
    if (barHost && typeof ResizeObserver === 'function') {
      barRO = new ResizeObserver(() => positionBar());
      barRO.observe(barHost);
    }
  }
  function positionBar() {
    const b = document.getElementById('ttsbar');
    if (!b || b.classList.contains('hidden')) return;
    const isMob = document.documentElement.classList.contains('phone') || document.documentElement.classList.contains('mobile');
    if (!isMob && barHost && barHost.isConnected) {
      const r = barHost.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) {
        const cx = Math.round(r.left + r.width / 2);
        const bot = Math.max(8, Math.round(window.innerHeight - r.bottom + 10));
        b.style.left = Math.max(100, Math.min(window.innerWidth - 100, cx)) + 'px';
        b.style.bottom = bot + 'px';
        b.style.maxWidth = Math.max(180, Math.round(r.width - 16)) + 'px';
        return;
      }
    }
    b.style.left = '';
    b.style.bottom = '';
    b.style.maxWidth = '';
  }
  window.addEventListener('resize', positionBar);

  /** the little player that shows while something is read: previous verse, pause, next verse, stop */
  function bar(label) {
    let b = document.getElementById('ttsbar');
    if (!b) {
      b = document.createElement('div'); b.id = 'ttsbar';
      b.innerHTML = `<span class="ttslbl" id="ttsLbl"></span><button type="button" data-t="prev" title="Previous verse">${SVG.prev}</button><button type="button" data-t="pause" title="Pause / continue">${SVG.pause}</button><button type="button" data-t="next" title="Next verse">${SVG.next}</button><button type="button" data-t="stop" title="Stop reading">${SVG.stop}</button>`;
      b.addEventListener('click', e => {
        const t = e.target.closest('button'); if (!t) return;
        if (ns) {   // Android: the service does the reading; the buttons only tell it
          const k = t.dataset.t;
          if (k === 'stop') stop();
          else if (k === 'pause') { ctl.paused = !ctl.paused; t.innerHTML = ctl.paused ? SVG.play : SVG.pause; nativeCall(ctl.paused ? 'pause' : 'resume'); emit(); }
          else nativeCall(k === 'next' ? 'next' : 'prev');
          return;
        }
        if (t.dataset.t === 'stop') stop();
        else if (t.dataset.t === 'pause') { ctl.paused = !ctl.paused; t.innerHTML = ctl.paused ? SVG.play : SVG.pause; if (ctl.paused) cancelSpeech(); emit(); }
        else { ctl.jump = t.dataset.t === 'next' ? 1 : -1; cancelSpeech(); }
      });
      document.body.appendChild(b);
    }
    b.classList.remove('hidden'); b.querySelector('[data-t="pause"]').innerHTML = ctl.paused ? SVG.play : SVG.pause;
    document.getElementById('ttsLbl').textContent = label || '';
    positionBar();
    emit(label || '');
  }
  /** read pieces one after another, marking each element while it is read; true when all were read */
  async function speakPieces(pieces, lang, my, label) {
    const v = await voiceFor(lang);
    if (!v) { flash(isLinuxHost() ? 'No voice found on Linux – install Speech Dispatcher (e.g. RHVoice) or download a Piper natural voice in Options → Read aloud' : (have() ? `No voice for ${NAMES[lang] || lang} on this device – choose one in Options → Read aloud` : 'Reading aloud is not available on this device')); return false; }
    let k = 0;
    while (k < pieces.length) {
      if (!alive(my)) return false;
      const p = pieces[k]; const t = String(p.text || '').replace(/\s+/g, ' ').trim();
      if (!t) { k++; continue; }
      marks(false);
      if (desk && p.ref) {
        desk.cur = p.ref;
        if (window.TimotheosTv && TimotheosTv.isLive && TimotheosTv.isLive() && p.ref.v) {
          if (state && state.ref) state.ref.v = p.ref.v;
          TimotheosTv.onActiveVerseChanged();
        }
      }
      if (p.els && p.els.length) { for (const x of p.els) x.classList.add('speaking'); scrollQuiet(p.els[0]); }
      else if (p.el) {
        p.el.classList.add('speaking'); scrollQuiet(p.el);
        if (!p.ref && window.TimotheosTv && TimotheosTv.onBookParagraphSpoken) TimotheosTv.onBookParagraphSpoken(p.el);
      }
      bar(p.label || label);
      ctl.jump = 0; const cs = chunks(t);
      for (let ci = 0; ci < cs.length;) {
        while (ctl.paused && alive(my) && !ctl.target) await sleep(150);
        if (!alive(my) || ctl.jump || ctl.target) break;
        if (window.TimotheosTv && TimotheosTv.shouldRouteAudio && TimotheosTv.shouldRouteAudio() && TimotheosTv.prefetchVerseAudio) {
          const nextTxt = cs[ci + 1] || (pieces[k + 1] && chunks(String(pieces[k + 1].text || '').replace(/\s+/g, ' ').trim())[0]);
          if (nextTxt) setTimeout(() => { if (alive(my)) TimotheosTv.prefetchVerseAudio(nextTxt, v, cfg()); }, 180);
        }
        await sayOne(cs[ci], v);
        while (ctl.paused && alive(my) && !ctl.target) { await sleep(150); if (!ctl.paused && !ctl.target) ci--; }   // after a pause the same piece is read again
        ci++;
      }
      if (!alive(my)) return false;
      if (ctl.target) return 'target';
      if (ctl.jump) { k = Math.max(0, k + ctl.jump); ctl.jump = 0; continue; }
      k++;
    }
    return alive(my);
  }
  /** the readable text of an element: without verse numbers, Strong's numbers, footnote marks, cross-references */
  function readable(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('sup, .xrs, .unote, .noteicon, .vno, .cm, .cl, .fnlist, .rabbr, .src').forEach(x => {
      x.replaceWith(document.createTextNode(' '));
    });
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }
  const sameCh = (a, b) => a && b && a.b === b.b && a.c === b.c;
  function bibleNav(bibleId) {
    const all = state.nav || [];
    if (!bibleId) return all;
    const out = [];
    for (const k of all) {
      if (!k.has) { out.push(k); continue; }
      const ch = k.has[bibleId];
      if (!ch || !ch.length) continue;
      out.push(ch.length === k.chapterList.length ? k : Object.assign(Object.create(k), { chapterList: ch, chapters: ch[ch.length - 1] }));
    }
    return out.length ? out : all;
  }
  function nextRef(r, bibleId) {
    const L = bibleNav(bibleId);
    if (!L.length || !r) return null;
    const k = L.findIndex(x => x.id === r.b);
    if (k >= 0) {
      const bk = L[k];
      const j = bk.chapterList.indexOf(r.c);
      if (j >= 0 && j + 1 < bk.chapterList.length) return { b: bk.id, c: bk.chapterList[j + 1] };
      if (j < 0) {
        const after = bk.chapterList.find(ch => ch > r.c);
        if (after != null) return { b: bk.id, c: after };
      }
      const n = L[k + 1];
      return n ? { b: n.id, c: n.chapterList[0] } : null;
    }
    const all = state.nav || [];
    const curOrd = all.findIndex(x => x.id === r.b);
    const n = L.find(x => all.findIndex(y => y.id === x.id) > curOrd);
    return n ? { b: n.id, c: n.chapterList[0] } : null;
  }
  async function goRef(i, r) { setActiveView(i, true); await go({ b: r.b, c: r.c, v: r.v || 1, fromSpeech: true }, false); }
  async function nextChapter(i) {
    const r = refOfView(i);
    const bibleId = (views()[i] || {}).bible;
    const nx = nextRef(r, bibleId);
    if (!nx) return false;                                                                    // the end of the Bible: nothing more to read
    await goRef(i, { b: nx.b, c: nx.c, v: 1 }); return true;
  }
  /** a Bible view, as set in Options → Read aloud: on to the end of the Bible, the chapter again and again, or a verse range again and again */
  async function speakView(i, btn) {
    if (busy) { stop(); return; }
    if (!have()) return flash('Reading aloud is not available on this device');
    setActiveView(i, true);
    const c = cfg(); let mode = c.mode;
    let range = null;
    if (mode === 'range') {
      range = c.from && c.to ? { from: c.from, to: c.to } : null;
      const ord = r => r && state.nav.findIndex(x => x.id === r.b) * 1e7 + r.c * 1e3 + r.v;
      if (!range || ord(range.from) > ord(range.to)) { flash('Set the verse range (From and To) in Options → Read aloud'); if (window.TimotheosOptions) TimotheosOptions.open('speech'); return; }
    }
    let bibleId = (views()[i] || {}).bible;
    const inf = state.infos.get(bibleId) || {};
    let lang = c.lang || langOf(inf.lang);
    const bypassNat = !!(window.TimotheosTv && TimotheosTv.shouldRouteAudio && TimotheosTv.shouldRouteAudio());
    if (nat() && !bypassNat) return speakNative(i, mode, range, lang, btn);
    const my = ++run; busy = true; ctl = { paused: false, jump: 0, target: null };
    desk = { kind: 'view', i, mode, range, lang, btn, bibleId, cur: null };
    setBarHost(btn || paneTexts()[i]);
    if (btn) btn.classList.add('on', 'ttsbtn');
    try {
      if (range) await goRef(i, range.from);
      let startV = null;
      for (let first = true; alive(my); first = false) {
        const root = paneTexts()[i]; if (!root) break;
        const cur = refOfView(i); let lo = 1, hi = Infinity;
        if (startV != null) { lo = startV; startV = null; }
        else if (range) { if (sameCh(cur, range.from)) lo = range.from.v; if (sameCh(cur, range.to)) hi = range.to.v; }
        else if (mode === 'bible' && first) lo = cur.v || 1;                                   // from the selected verse on
        const byV = new Map();
        for (const r of root.querySelectorAll('tr[data-v], .pv[data-v]')) {
          const v = +r.dataset.v;
          if (v < lo || v > hi) continue;
          let g = byV.get(v);
          if (!g) { g = []; byV.set(v, g); }
          g.push(r);
        }
        const pieces = [...byV.entries()].map(([v, els]) => ({
          text: els.map(el => readable(el.querySelector('td[data-col]') || el)).filter(Boolean).join(' '),
          el: els[0],
          els,
          ref: { b: cur.b, c: cur.c, v },
          label: refName({ b: cur.b, c: cur.c, v }),
        }));
        const ok = pieces.length ? await speakPieces(pieces, lang, my) : true;
        if (!ok) break;
        if (ok === 'target') {
          const tg = ctl.target; ctl.target = null;
          if (!tg) continue;
          bibleId = (views()[i] || {}).bible;
          const ninf = state.infos.get(bibleId) || {};
          lang = cfg().lang || langOf(ninf.lang);
          if (range) { range = null; mode = 'bible'; }
          if (desk) { desk.bibleId = bibleId; desk.lang = lang; desk.mode = mode; desk.range = range; desk.cur = null; }
          startV = tg.v || 1;
          continue;
        }
        if (mode === 'chapter') continue;                                                      // the same chapter again
        if (range && sameCh(cur, range.to)) { await goRef(i, range.from); continue; }          // the range again
        if (!(await nextChapter(i))) break;                                                    // on into the next chapter, until the Bible ends
      }
    } finally { if (my === run) stop(); }
  }
  /* ---- Android: the reading is done by a native foreground service (android/SpeechService.kt.tpl) ----
   * The page hands over the verses of the chapter and of the chapters after it; the service speaks them one after another with
   * the screen on or off, holds the audio and the CPU, and shows a notification player with previous / pause / next / stop.
   * The page only marks the verse that is being read, turns to the next chapter with it, and keeps the playlist filled up. */
  const nat = () => !!(window.TwSpeech && typeof window.TwSpeech.start === 'function');
  const nativeCall = (fn, ...a) => { try { return window.TwSpeech[fn](...a); } catch (e) { return null; } };
  const NAHEAD = 15;                // chapters kept in the playlist after the one being read
  let ns = null;                    // { kind, i, mode, loop, metas:[{b,c,v,lbl,el}], bibleId, last, starts, g, exhausted, want, cur, shown, lang, btn, range }
  /** the readable verses of a chapter, from the Bible's own text (no pane has to show it) */
  async function chapPieces(bibleId, b, c, lo, hi) {
    const d = await api.chapter([bibleId], b, c);
    const inf = state.infos.get(bibleId) || { rules: [] };
    const show = Object.assign({}, state.settings.show, { strongs: false, morph: false, footnotes: false });
    const out = [];
    for (const r of d.rows) {
      if (r.cells[0] == null || r.v < 1 || r.v < lo || r.v > hi) continue;
      const el = document.createElement('div');
      el.innerHTML = TWRender.render(r.cells[0], inf, show, { fn: { n: 0 }, b });
      const text = readable(el); if (text) out.push({ v: r.v, text, lbl: refName({ b, c, v: r.v }) });
    }
    return out;
  }
  /** add verses to the playlist: one group per verse (previous / next move by group), a piece per sentence-sized chunk */
  function nAdd(s, list, ps, b, c) {
    for (const p of ps) { s.g++; for (const t of chunks(p.text)) { s.metas.push({ b, c, v: p.v, lbl: p.lbl }); list.push({ t, g: s.g, l: p.lbl, r: `${b}.${c}.${p.v}` }); } }
  }
  async function showPiece(m) {
    const s = ns; if (!s || !m) return;
    bar(m.lbl);
    if (m.el) { marks(false); if (m.el.isConnected) { m.el.classList.add('speaking'); scrollQuiet(m.el); } return; }
    if (!s.shown || s.shown.b !== m.b || s.shown.c !== m.c) {
      const cur = refOfView(s.i); s.shown = { b: m.b, c: m.c };
      if (cur.b !== m.b || cur.c !== m.c) await goRef(s.i, { b: m.b, c: m.c, v: m.v });
      if (ns !== s) return;
    }
    marks(false);
    const root = paneTexts()[s.i]; const els = root ? [...root.querySelectorAll(`tr[data-v="${m.v}"], .pv[data-v="${m.v}"]`)] : [];
    if (els.length) { for (const el of els) el.classList.add('speaking'); scrollQuiet(els[0]); }
  }
  async function pump() {
    const s = ns; if (!s || s.pumping) return; s.pumping = true;
    try { let last = -1; while (ns === s && last !== s.want) { last = s.want; if (!document.hidden) await showPiece(s.metas[last]); } } finally { s.pumping = false; }
  }
  async function topUp() {
    const s = ns; if (!s || s.kind !== 'view' || s.mode !== 'bible' || s.topping || s.exhausted) return;
    s.topping = true;
    try {
      while (ns === s && !s.exhausted && s.starts.filter(x => x > s.cur).length < NAHEAD) {
        const nx = nextRef(s.last, s.bibleId);
        if (!nx) { s.exhausted = true; nativeCall('setHasMore', false); break; }
        const ps = await chapPieces(s.bibleId, nx.b, nx.c, 1, Infinity);
        if (ns !== s) return;
        s.last = nx;
        const list = [];
        const startIdx = s.metas.length;
        nAdd(s, list, ps, nx.b, nx.c);
        if (list.length) {
          s.starts.push(startIdx);
          nativeCall('append', JSON.stringify(list));
        }
      }
    } catch (e) { /* what is queued goes on */ } finally { s.topping = false; }
  }
  function onNative(e) {
    const s = ns; if (!s || !e) return;
    if (e.t === 'piece') { s.cur = s.want = e.i; pump(); topUp(); }
    else if (e.t === 'need') { topUp(); }
    else if (e.t === 'state') {
      if (!e.playing && !e.paused) { stop(); return; }
      ctl.paused = !!e.paused; const b = document.getElementById('ttsbar'); if (b) b.querySelector('[data-t="pause"]').innerHTML = ctl.paused ? SVG.play : SVG.pause; emit();
    } else if (e.t === 'end') stop();
    else if (e.t === 'err') { flash(e.msg || 'Reading aloud stopped'); stop(); }
  }
  /** Android keeps reading with the screen off; when the page is back it catches up with where the service is */
  function nativeSync() {
    if (!nat()) return;
    let st; try { st = JSON.parse(window.TwSpeech.state()); } catch (e) { return; }
    if (!ns) { if (st.playing || st.paused) reattach(); return; }
    if (!st.playing && !st.paused) { stop(); return; }
    ctl.paused = !!st.paused; ns.cur = ns.want = st.idx;
    const m = ns.metas[st.idx]; if (m) bar(m.lbl); else emit();
    pump(); topUp();
  }
  /** the page was rebuilt while the service kept reading: pick the reading up again */
  function reattach() {
    let snap, ctx = {};
    try { snap = JSON.parse(window.TwSpeech.snapshot()); ctx = JSON.parse(snap.ctx || '{}'); } catch (e) { return; }
    if (ctx.kind !== 'view' || !snap.pieces || !snap.pieces.length || !state.nav || !state.nav.length) { if (!ctx.kind || ctx.kind !== 'view') nativeCall('stop'); return; }
    const metas = snap.pieces.map(p => { const a = String(p.r || '').split('.').map(Number); return { b: a[0], c: a[1], v: a[2], lbl: p.l }; });
    const starts = []; metas.forEach((m, k) => { if (k === 0 || m.b !== metas[k - 1].b || m.c !== metas[k - 1].c) starts.push(k); });
    const last = metas[metas.length - 1];
    const inf = state.infos.get(ctx.bibleId) || {};
    run++; busy = true; ctl = { paused: !!snap.paused, jump: 0, target: null };
    ns = { kind: 'view', i: Math.min(ctx.i || 0, Math.max(0, views().length - 1)), mode: ctx.mode || 'bible', loop: !!snap.loop, metas, bibleId: ctx.bibleId, last: { b: last.b, c: last.c },
      starts, g: snap.pieces.reduce((a, p) => Math.max(a, p.g || 0), 0), exhausted: false, want: snap.idx, cur: snap.idx, shown: null, lang: cfg().lang || langOf(inf.lang), btn: null, range: null };
    window.__twTts = onNative;
    const m = metas[snap.idx]; bar(m ? m.lbl : '');
    pump(); topUp();
  }
  /** Battery saver and battery optimisation stop background apps; reading aloud asks once to be left out of it (the user answers in Android's own dialog) */
  function batteryOk() { try { return !window.TwSpeech.batteryOk || window.TwSpeech.batteryOk(); } catch (e) { return true; } }
  function askBackground(force) {
    if (!nat() || batteryOk()) return;
    let asked = false; try { asked = localStorage.getItem('tw-bgask') === '1'; } catch (e) { /* no storage */ }
    if (asked && !force) return;
    try { localStorage.setItem('tw-bgask', '1'); } catch (e) { /* fine */ }
    setTimeout(() => nativeCall('allowBackground'), 700);
  }
  async function speakNative(i, mode, range, lang, btn, startRef) {
    const v = await voiceFor(lang);
    if (!v) return flash(`No voice for ${NAMES[lang] || lang} on this device – choose one in Options → Read aloud`);
    const c = cfg(); const bibleId = (views()[i] || {}).bible;
    if (range) await goRef(i, range.from);
    const cur = startRef || (range ? range.from : refOfView(i));
    run++; busy = true; ctl = { paused: false, jump: 0, target: null };
    if (btn) btn.classList.add('on', 'ttsbtn');
    const s = ns = { kind: 'view', i, mode, loop: mode !== 'bible', metas: [], bibleId, last: { b: cur.b, c: cur.c }, starts: [], g: 0, exhausted: false, want: 0, cur: 0, shown: { b: cur.b, c: cur.c }, lang, btn, range };
    const payload = [];
    let startIdx = 0;
    try {
      const addChap = async (b, c2, lo, hi) => {
        const ps = await chapPieces(bibleId, b, c2, lo, hi);
        if (!ps.length) return false;
        s.starts.push(s.metas.length);
        nAdd(s, payload, ps, b, c2);
        return true;
      };
      if (range) {
        let r = { b: range.from.b, c: range.from.c };
        for (let n = 0; n < 200 && r; n++) { await addChap(r.b, r.c, sameCh(r, range.from) ? range.from.v : 1, sameCh(r, range.to) ? range.to.v : Infinity); if (sameCh(r, range.to)) break; r = nextRef(r, bibleId); }
      } else if (mode === 'chapter') {
        await addChap(cur.b, cur.c, 1, Infinity);
        if (cur.v > 1) {
          const idx = s.metas.findIndex(m => m.b === cur.b && m.c === cur.c && m.v >= cur.v);
          if (idx >= 0) startIdx = idx;
        }
      } else {
        await addChap(cur.b, cur.c, cur.v || 1, Infinity);
        // preload up to 2 following non-empty chapters directly into the initial start payload
        let preloaded = 0;
        while (ns === s && preloaded < 2) {
          const nx = nextRef(s.last, bibleId);
          if (!nx) { s.exhausted = true; break; }
          s.last = nx;
          if (await addChap(nx.b, nx.c, 1, Infinity)) preloaded++;
        }
      }
      if (ns !== s) return;                                   // stopped while the text was being fetched
      if (!payload.length) { flash('Nothing to read here'); stop(); return; }
      s.cur = s.want = startIdx;
      window.__twTts = onNative;
      nativeCall('start', JSON.stringify({ pieces: payload, loop: s.loop, hasMore: mode === 'bible' && !s.exhausted, voice: v.voiceURI, lang: v.lang, rate: c.rate || 1, pitch: c.pitch || 1, volume: c.volume == null ? 1 : c.volume,
        label: s.metas[startIdx].lbl, start: startIdx, ctx: JSON.stringify({ kind: 'view', mode, i, bibleId }) }));
      bar(s.metas[startIdx].lbl); pump(); askBackground();
      topUp();
    } catch (e) { flash('Could not start reading aloud'); if (ns === s) stop(); }
  }
  /** when the user taps a verse or navigates to another chapter/book while reading aloud, follow them immediately */
  function onUserNavigate(paneIdx, ref) {
    if (!busy || !ref || ref.b == null || ref.c == null) return;
    const v = ref.v || 1;
    if (nat() && ns) {
      const s = ns;
      if (!s || s.kind !== 'view') return;
      if (paneIdx !== s.i && (typeof sameMove !== 'function' || !sameMove(paneIdx, s.i))) return;
      const curBibleId = (views()[s.i] || {}).bible;
      const curM = s.metas[s.cur];
      if (curBibleId === s.bibleId && curM && curM.b === ref.b && curM.c === ref.c && curM.v === v) return;
      if (curBibleId === s.bibleId && (s.mode === 'bible' || (s.mode === 'chapter' && curM && curM.b === ref.b && curM.c === ref.c))) {
        const idx = s.metas.findIndex(m => m.b === ref.b && m.c === ref.c && m.v >= v);
        if (idx >= 0) {
          s.cur = s.want = idx;
          s.shown = { b: ref.b, c: ref.c };
          nativeCall('seek', idx);
          bar(s.metas[idx].lbl);
          pump();
          topUp();
          return;
        }
      }
      const nextInf = state.infos.get(curBibleId) || {};
      const nextLang = cfg().lang || langOf(nextInf.lang);
      const nextMode = s.mode === 'range' ? 'bible' : s.mode;
      speakNative(s.i, nextMode, null, nextLang, s.btn, { b: ref.b, c: ref.c, v });
      return;
    }
    if (!desk || desk.kind !== 'view') return;
    if (paneIdx !== desk.i && (typeof sameMove !== 'function' || !sameMove(paneIdx, desk.i))) return;
    const curBibleId = (views()[desk.i] || {}).bible;
    if (desk.cur && desk.cur.b === ref.b && desk.cur.c === ref.c && desk.cur.v === v && desk.bibleId === curBibleId) return;
    ctl.target = { b: ref.b, c: ref.c, v, bibleId: curBibleId };
    cancelSpeech();
  }
  async function speakTopicNative(pieces, lang, title, btn) {
    const v = await voiceFor(lang);
    if (!v) return flash(`No voice for ${NAMES[lang] || lang} on this device – choose one in Options → Read aloud`);
    const c = cfg(); run++; busy = true; ctl = { paused: false, jump: 0 }; if (btn) btn.classList.add('on', 'ttsbtn');
    const s = ns = { kind: 'topic', i: 0, mode: 'topic', loop: false, metas: [], g: 0, want: 0, cur: 0, starts: [], exhausted: true };
    const payload = [];
    for (const p of pieces) { const t = String(p.text || '').replace(/\s+/g, ' ').trim(); if (!t) continue; s.g++; for (const x of chunks(t)) { s.metas.push({ el: p.el, lbl: title }); payload.push({ t: x, g: s.g, l: title, r: '' }); } }
    if (!payload.length) { stop(); return; }
    window.__twTts = onNative;
    nativeCall('start', JSON.stringify({ pieces: payload, loop: false, voice: v.voiceURI, lang: v.lang, rate: c.rate || 1, pitch: c.pitch || 1, volume: c.volume == null ? 1 : c.volume, label: title, start: 0, ctx: JSON.stringify({ kind: 'topic' }) }));
    bar(title); pump(); askBackground();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) nativeSync(); });
  if (nat()) setTimeout(nativeSync, 3500);

  /** the open Library or Book Module topic */
  async function speakTopic(btn, bodyEl, modId) {
    const body = bodyEl || document.querySelector('#libBody'); if (!body || !body.textContent.trim()) return flash('Open a topic first');
    if (busy) { stop(); return; }
    const targetId = modId || TimotheosModules.lib.cur;
    const m = (state.modules.books || []).find(b => b.id === targetId) || {};
    const blocks = [...body.querySelectorAll('h4, p, li, td')].filter(e => !e.querySelector('p, li, td') && readable(e));
    const pieces = blocks.length ? blocks.map(el => ({ text: readable(el), el })) : readable(body).split(/(?<=[.!?])\s+/).map(text => ({ text }));
    const bypassNat = !!(window.TimotheosTv && TimotheosTv.shouldRouteAudio && TimotheosTv.shouldRouteAudio());
    if (nat() && !bypassNat) return speakTopicNative(pieces, cfg().lang || langOf(m.lang), m.title || '', btn);
    const my = ++run; busy = true; ctl = { paused: false, jump: 0 }; setBarHost(btn || body); if (btn) btn.classList.add('on', 'ttsbtn');
    try { await speakPieces(pieces, cfg().lang || langOf(m.lang), my, m.title || ''); } finally { if (my === run) stop(); }
  }
  async function sample(l) {
    if (busy) stop();
    const t = { en: 'For God so loved the world.', fil: 'Sapagka\'t gayon na lamang ang pagsinta ng Dios sa sanglibutan.' };
    const my = ++run; busy = true; ctl = { paused: false, jump: 0 }; setBarHost(null);
    try { await speakPieces([{ text: t[l] || NAMES[l] || l }], l, my, ''); } finally { if (my === run) stop(); }
  }

  /* ---- Options → Read aloud ---- */
  function voiceRows(all, c, langs) {
    const sel = l => {
      const same = all.filter(v => sameLang(v.lang, l)), rest = all.filter(v => !sameLang(v.lang, l));
      const opt = v => `<option value="${esc(v.voiceURI)}"${c.voices[l] === v.voiceURI ? ' selected' : ''}>${/natural|neural|online/i.test(v.name) ? '★ ' : ''}${esc(v.name)} (${esc(v.lang)})</option>`;
      return `<select data-tl="${l}"><option value="">Automatic${same.length ? '' : ' – no voice for this language'}</option>${same.length ? `<optgroup label="${esc(NAMES[l] || l)}">${same.map(opt).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="Other languages">${rest.map(opt).join('')}</optgroup>` : ''}</select>`;
    };
    return langs.map(l => `<div class="ttsrow"><span>${esc(NAMES[l] || l)}</span>${sel(l)}<button type="button" class="tb" data-try="${l}" title="Try this voice">▶</button></div>`).join('');
  }
  let piperProgWired = false;
  async function fillOptions(root) {
    if (!root) return;
    linuxCache = null;
    const all = await voices(); const c = cfg();
    const inf = state.infos.get(((views()[state.active] || {}).bible)) || {};
    const langs = [...new Set(['en', 'fil', langOf(inf.lang), ...Object.keys(c.voices)])];
    const pct = v => Math.round(v * 100) + '%';
    const refTxt = r => r ? refName(r) : '';
    const piperCat = (hasPiperHost() && api.ttsPiperCatalog) ? await api.ttsPiperCatalog().catch(() => null) : null;
    const hasNaturalPiper = all.some(v => v.backend === 'piper');
    const piperPickHtml = () => {
      const vs = (piperCat && piperCat.voices) || [];
      const groups = new Map();
      for (const v of vs) {
        const g = v.group || 'Voices';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(v);
      }
      return [...groups.entries()].map(([g, items]) =>
        `<optgroup label="${esc(g)}">${items.map(v => {
          const mb = v.sizeMB ?? v.sizeMb;
          return `<option value="${esc(v.id)}">${esc(v.name)}${v.installed ? ' (installed ✓)' : (mb != null ? ` (~${mb} MB)` : '')}</option>`;
        }).join('')}</optgroup>`
      ).join('');
    };
    const piperBox = (hasPiperHost() && piperCat && piperCat.voices && piperCat.voices.length) ? `
      <h4>Natural voices (offline)</h4>
      <p class="small">${hasNaturalPiper ? 'A natural Piper neural voice is installed and runs 100% offline. You can add another voice below.' : 'Download a free Piper natural neural voice once (~60 MB) for human-sounding offline Read Aloud on Linux, Windows, and macOS.'}</p>
      <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
        <select id="ttsPiperPick" style="flex:1;min-width:180px">${piperPickHtml()}</select>
        <button type="button" class="primary" id="ttsPiperInstall">Download &amp; Use Natural Voice</button>
      </div>
      <p class="small" id="ttsPiperStatus" aria-live="polite"></p>` : '';
    const hintTail = isLinuxHost()
      ? (all.length ? 'Built-in Piper natural voices and Linux Speech Dispatcher voices (such as RHVoice or system Piper) are supported. More Piper voices can be downloaded below.' : 'Download a natural Piper voice below, or configure Linux Speech Dispatcher (such as RHVoice or system Piper).')
      : 'More voices come with the device\'s own speech settings.';
    root.innerHTML = `${have() ? `<p class="small">${all.length} voice${all.length === 1 ? '' : 's'} found on this device. A Bible is read in the voice chosen for its language. ${hintTail}</p>` : '<p class="note">Reading aloud is not available on this device.</p>'}${piperBox}
      <h4>Language and voice</h4>
      <div class="orow"><span class="olbl">Read in</span><select id="ttsLang"><option value="">Automatic (the language of the Bible)</option>${Object.entries(NAMES).map(([k, n]) => `<option value="${k}"${c.lang === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="ttslangs">${voiceRows(all, c, langs)}</div>
      <div class="ttsrow"><span>Another language</span><select id="ttsAdd"><option value="">Add…</option>${Object.entries(NAMES).filter(([k]) => !langs.includes(k)).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select><span></span></div>
      <h4>Sound</h4>
      <label class="ttsrow"><span>Volume</span><input type="range" id="ttsVol" min="0" max="1" step="0.05" value="${c.volume == null ? 1 : c.volume}"><b id="ttsVolV">${pct(c.volume == null ? 1 : c.volume)}</b></label>
      <label class="ttsrow"><span>Pitch</span><input type="range" id="ttsPitch" min="0.5" max="2" step="0.05" value="${c.pitch || 1}"><b id="ttsPitchV">${(c.pitch || 1).toFixed(2)}</b></label>
      <label class="ttsrow"><span>Tempo (speed)</span><input type="range" id="ttsRate" min="0.5" max="2" step="0.05" value="${c.rate || 1}"><b id="ttsRateV">${(c.rate || 1).toFixed(2)}</b></label>
      ${nat() ? `<h4>Background playback</h4><p class="small">Reading aloud goes on with the screen locked or the app in the background, with the player in the notification. Battery saver can still stop a background app unless Android is told to leave Timotheos out of it.</p><div class="row"><button type="button" id="ttsBg">Allow background playback…</button><span class="small" id="ttsBgState">${batteryOk() ? 'Battery: no restriction for Timotheos ✓' : 'Battery: restricted – tap the button and choose Allow'}</span></div>` : ''}
      <h4>What to read</h4>
      <label class="ttsmode"><input type="radio" name="ttsMode" value="bible"${c.mode === 'bible' ? ' checked' : ''}> Read on, chapter after chapter, to the end of the Bible</label>
      <label class="ttsmode"><input type="radio" name="ttsMode" value="chapter"${c.mode === 'chapter' ? ' checked' : ''}> Repeat the whole chapter</label>
      <label class="ttsmode"><input type="radio" name="ttsMode" value="range"${c.mode === 'range' ? ' checked' : ''}> Repeat a verse range</label>
      <div class="ttsrange${c.mode === 'range' ? '' : ' dim'}">
        <label>From <input id="ttsFrom" value="${esc(refTxt(c.from))}" placeholder="e.g. John 3:16" spellcheck="false"></label><button type="button" class="tb" data-cur="from" title="Use the verse that is active now">Use current verse</button>
        <label>To <input id="ttsTo" value="${esc(refTxt(c.to))}" placeholder="e.g. John 3:21" spellcheck="false"></label><button type="button" class="tb" data-cur="to" title="Use the verse that is active now">Use current verse</button>
      </div>
      <p class="small">Reading starts from the verse that is active in the Bible view (the whole chapter, or the start of the range, for the repeat settings). Stop it with the stop button of the small player that shows while it reads.</p>
      <div class="row"><button type="button" class="primary" id="ttsGo" data-ttsgo>▶ Read the active Bible view now</button><button type="button" id="ttsStop">■ Stop</button></div>`;
    const set = (k, v) => { const n = cfg(); n[k] = v; store(n); };
    root.onchange = async e => {
      const t = e.target;
      if (t.matches('[data-tl]')) { const n = cfg(); if (t.value) n.voices[t.dataset.tl] = t.value; else delete n.voices[t.dataset.tl]; store(n); }
      else if (t.id === 'ttsAdd' && t.value) { const l = t.value; const row = document.createElement('div'); row.innerHTML = voiceRows(await voices(), cfg(), [l]); root.querySelector('.ttslangs').appendChild(row.firstChild); t.value = ''; }
      else if (t.id === 'ttsLang') set('lang', t.value);
      else if (t.name === 'ttsMode') { set('mode', t.value); root.querySelector('.ttsrange').classList.toggle('dim', t.value !== 'range'); }
      else if (t.id === 'ttsFrom' || t.id === 'ttsTo') {
        const key = t.id === 'ttsFrom' ? 'from' : 'to';
        const r = t.value.trim() ? await api.parseRef(t.value) : null;
        if (t.value.trim() && !r) { flash('Not a reference: ' + t.value); t.value = refTxt(cfg()[key]); return; }
        set(key, r ? { b: r.b, c: r.c, v: r.v } : null); t.value = refTxt(cfg()[key]);
      }
    };
    root.oninput = e => {
      const t = e.target;
      if (t.id === 'ttsVol') { set('volume', +t.value); root.querySelector('#ttsVolV').textContent = pct(+t.value); }
      else if (t.id === 'ttsPitch') { set('pitch', +t.value); root.querySelector('#ttsPitchV').textContent = (+t.value).toFixed(2); }
      else if (t.id === 'ttsRate') { set('rate', +t.value); root.querySelector('#ttsRateV').textContent = (+t.value).toFixed(2); }
    };
    if (!piperProgWired && api && api.onTtsProgress) {
      piperProgWired = true;
      api.onTtsProgress(p => {
        const st = document.getElementById('ttsPiperStatus');
        if (st && p && p.text) st.textContent = p.text;
      });
    }
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.try) sample(t.dataset.try);
      else if (t.id === 'ttsPiperInstall') {
        if (window.TimotheosNet && !TimotheosNet.isAllowed(state.settings)) {
          if (TimotheosNet.requireOnline && !(await TimotheosNet.requireOnline('Download Natural Voice'))) return;
        }
        const pick = root.querySelector('#ttsPiperPick');
        const st = root.querySelector('#ttsPiperStatus');
        const id = pick ? pick.value : 'en_US-lessac-medium';
        t.disabled = true;
        if (st) st.textContent = 'Starting download…';
        try {
          const r = await api.ttsInstallPiper(id);
          if (r && r.ok && r.voice) {
            const n = cfg();
            const l = langOf(r.voice.lang);
            n.voices[l] = r.voice.voiceURI;
            store(n);
            linuxCache = null;
            flash(`${r.voice.name} installed and selected`);
            await fillOptions(root);
            return;
          }
          if (st) st.textContent = (r && r.error) || 'Download failed.';
        } catch (err) {
          if (st) st.textContent = err && err.message ? err.message : 'Download failed.';
        } finally {
          t.disabled = false;
        }
      }
      else if (t.dataset.cur) { const r = { ...refOfView(state.active) }; set(t.dataset.cur, { b: r.b, c: r.c, v: r.v }); root.querySelector(t.dataset.cur === 'from' ? '#ttsFrom' : '#ttsTo').value = refTxt(r); }
      else if (t.id === 'ttsGo') { const o = document.getElementById('optionsDlg'); if (o) o.classList.add('hidden'); speakView(state.active, null); }
      else if (t.id === 'ttsStop') stop();
      else if (t.id === 'ttsBg') { askBackground(true); setTimeout(() => { const st = root.querySelector('#ttsBgState'); if (st) st.textContent = batteryOk() ? 'Battery: no restriction for Timotheos ✓' : 'Battery: restricted – tap the button and choose Allow'; }, 4000); }
    };
  }
  /** the old "Read Aloud: Voices…" menu entry: the settings page */
  function voicesDialog() { if (window.TimotheosOptions) TimotheosOptions.open('speech'); }
  /** quick dropdown menu beside any Read Aloud speaker icon to switch voices in one click */
  async function openVoiceMenu(anchor, opts) {
    document.querySelectorAll('.tts-vmenu').forEach(x => x.remove());
    opts = opts || {};
    const c = cfg();
    let lang = c.lang || '';
    if (!lang && opts.lang) lang = langOf(opts.lang);
    if (!lang && typeof opts.viewIdx === 'number') {
      const v = views()[opts.viewIdx];
      const inf = v && state.infos ? state.infos.get(v.bible) : null;
      if (inf && inf.lang) lang = langOf(inf.lang);
    }
    if (!lang) {
      const inf = state.infos ? state.infos.get(((views()[state.active] || {}).bible)) : null;
      lang = langOf(inf && inf.lang);
    }
    linuxCache = null;
    const all = await voices();
    const curUri = (c.voices && c.voices[lang]) || '';
    const isNat = v => v.backend === 'piper' || /natural|neural|online/i.test(v.name || '');
    const same = all.filter(v => sameLang(v.lang, lang)).sort((a, b) => (isNat(b) ? 1 : 0) - (isNat(a) ? 1 : 0));
    const rest = all.filter(v => !sameLang(v.lang, lang)).sort((a, b) => (isNat(b) ? 1 : 0) - (isNat(a) ? 1 : 0));
    const m = document.createElement('div');
    m.className = 'menu tts-vmenu';
    m.setAttribute('role', 'menu');
    const row = (uri, label, sub, checked) =>
      `<button type="button" role="menuitemradio" aria-checked="${checked ? 'true' : 'false'}" class="${checked ? 'on' : ''}" data-uri="${esc(uri)}"><span class="ttsv-chk">${checked ? '✓' : ''}</span><span class="ttsv-lbl">${esc(label)}</span>${sub ? `<span class="small">${esc(sub)}</span>` : ''}</button>`;
    const parts = [];
    parts.push(`<div class="mh">Voice (${esc(NAMES[lang] || lang)})</div>`);
    parts.push(row('', 'Automatic', '', !curUri));
    if (same.length) {
      for (const v of same) parts.push(row(v.voiceURI, (isNat(v) ? '★ ' : '') + v.name, v.lang || '', curUri === v.voiceURI));
    } else if (!all.length) {
      parts.push(`<div class="small" style="padding:4px 8px">No voices found yet.</div>`);
    }
    if (rest.length) {
      parts.push('<div class="msep"></div><div class="mh">Other languages</div>');
      for (const v of rest.slice(0, 30)) parts.push(row(v.voiceURI, (isNat(v) ? '★ ' : '') + v.name, v.lang || '', curUri === v.voiceURI));
    }
    parts.push('<div class="msep"></div><button type="button" data-act="opts"><span class="ttsv-chk"></span><span class="ttsv-lbl">More voice settings…</span></button>');
    m.innerHTML = parts.join('');
    document.body.appendChild(m);
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: 80, bottom: 80, right: 80 };
    const mw = m.offsetWidth || 240, mh = m.offsetHeight || 220;
    const left = Math.max(4, Math.min(r.left, window.innerWidth - mw - 4));
    const top = (r.bottom + 4 + mh > window.innerHeight - 4) ? Math.max(4, r.top - mh - 4) : (r.bottom + 4);
    m.style.left = Math.round(left) + 'px';
    m.style.top = Math.round(top) + 'px';
    const off = () => { m.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', key, true); };
    const away = e => { if (!m.contains(e.target) && (!anchor || !anchor.contains(e.target))) off(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); off(); } };
    if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, anchor, off);
    setTimeout(() => { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', key, true); }, 0);
    m.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      off();
      if (b.dataset.act === 'opts') { voicesDialog(); return; }
      const uri = b.dataset.uri || '';
      const n = cfg();
      if (uri) n.voices[lang] = uri; else delete n.voices[lang];
      store(n);
      const picked = all.find(v => v.voiceURI === uri);
      flash('Voice: ' + (picked ? picked.name : 'Automatic'));
    });
  }
  /** the player's buttons, for the phone screens' own players: 'prev' | 'pause' | 'next' | 'stop' */
  function control(t) { const b = document.getElementById('ttsbar'); const x = b && b.querySelector(`[data-t="${t}"]`); if (x) x.click(); else if (t === 'stop') stop(); }
  function setCfg(k, v) { const n = cfg(); n[k] = v; store(n); emit(); }
  window.TimotheosSpeech = {
    clearVoiceCache: () => { linuxCache = null; }, askBackground, speakView, speakTopic, voicesDialog, openVoiceMenu, fillOptions, stop, onUserNavigate, isSpeaking: () => busy, isPaused: () => ctl.paused, label: () => lastLabel, langOf, control, cfg, setCfg, voices, NAMES, sample, have };
})();
