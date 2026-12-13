/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* Local Wi-Fi Smart TV / Projector slide presentation controller.
 * Works identically on Android (Tauri Rust LAN server) and PC (Electron Node LAN server). */
/* global api, state, views, viewName, save, selectVerse, step, flashMsg, esc */
(function () {
  const TEMPLATES = [
    { id: 'navy_gold', name: 'Royal Navy & Gold', bg: 'linear-gradient(135deg,#163056,#050b16)', head: '#ebc874', fg: '#f8f5ee' },
    { id: 'parchment', name: 'Warm Parchment', bg: 'linear-gradient(135deg,#fbf7ec,#e3d3b4)', head: '#6f2d1e', fg: '#1f1914' },
    { id: 'sanctuary', name: 'Evening Sky', bg: 'linear-gradient(135deg,#10172c,#3a2330)', head: '#f4d08a', fg: '#faf6f0' },
    { id: 'slate', name: 'Deep Slate', bg: 'linear-gradient(135deg,#242934,#0c0e12)', head: '#8cc4ff', fg: '#ffffff' },
    { id: 'projector', name: 'Projector Black', bg: '#000000', head: '#ffd866', fg: '#ffffff' },
    { id: 'forest', name: 'Olive & Cedar', bg: 'linear-gradient(135deg,#19372c,#06100c)', head: '#dfd09f', fg: '#f4f7f2' },
  ];

  let live = false;
  let blank = false;
  let serverInfo = null;
  let modalEl = null;
  let pillEl = null;
  let pushTimer = null;
  let bookScrollTimer = null;
  let bookCtx = null;
  let curAudio = null;
  let audioSeq = 0;
  let audioCancel = null;
  let prefetchJob = null;

  function hostTv() {
    return window.TimotheosHost && window.TimotheosHost.tv ? window.TimotheosHost.tv : null;
  }

  function prefs() {
    const p = (state && state.settings && state.settings.tvPresent) || {};
    return {
      template: TEMPLATES.some(t => t.id === p.template) ? p.template : 'navy_gold',
      rangeCount: [1, 2, 3].includes(+p.rangeCount) ? +p.rangeCount : 1,
      fontScale: Math.max(0.7, Math.min(1.4, Number(p.fontScale) || 1)),
      showVerseNums: ['auto', 'on', 'off'].includes(p.showVerseNums) ? p.showVerseNums : 'auto',
      bgImage: typeof p.bgImage === 'string' ? p.bgImage : '',
      tvAudio: p.tvAudio !== false,
    };
  }

  function savePrefs(patch) {
    const next = Object.assign(prefs(), patch || {});
    if (state && state.settings) state.settings.tvPresent = next;
    if (typeof save === 'function') save({ tvPresent: next });
    if (live) pushSlide();
    renderPill();
    return next;
  }

  function activeBookName(bookId) {
    if (state && Array.isArray(state.nav)) {
      const bk = state.nav.find(x => x.id === bookId);
      if (bk && bk.name) return bk.name;
    }
    if (window.refName && state && state.ref) {
      return String(window.refName(state.ref) || '').replace(/\s+\d+:\d+.*$/, '').trim();
    }
    return `Book ${bookId}`;
  }

  function cleanVerseNode(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll('sup, .strong, .strongs, .morph, .lemma, .vno, .vnum, .vn, .cm, .cl, .fnlist, .rabbr, .src, .hide, .il-col-orig, .il-orig, .xrs, .xr, .fn, .xref, .unote, .noteicon, .heading, .hd, .vhead, h1, h2, h3, h4, button').forEach(el => el.remove());
    // Keep only safe inline formatting (Words of Jesus & italics)
    const walk = el => {
      let out = '';
      for (const ch of el.childNodes) {
        if (ch.nodeType === 3) {
          out += esc(ch.nodeValue || '');
        } else if (ch.nodeType === 1) {
          const tag = ch.tagName.toLowerCase();
          if (tag === 'br') { out += ' '; continue; }
          const inner = walk(ch);
          if (!inner) continue;
          if (ch.classList && ch.classList.contains('woj')) out += `<span class="woj">${inner}</span>`;
          else if (tag === 'em' || tag === 'i' || (ch.classList && ch.classList.contains('added'))) out += `<em>${inner}</em>`;
          else out += inner;
        }
      }
      return out;
    };
    const html = walk(clone).replace(/\s+/g, ' ').trim();
    const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    return { html, text };
  }

  function sanitizeBookBlockHtml(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll('button, script, style, .nbtools, .editbar, .hint').forEach(el => el.remove());
    const walk = el => {
      let out = '';
      for (const ch of el.childNodes) {
        if (ch.nodeType === 3) {
          out += esc(ch.nodeValue || '');
        } else if (ch.nodeType === 1) {
          const tag = ch.tagName.toLowerCase();
          if (tag === 'br') { out += '<br>'; continue; }
          const inner = walk(ch);
          if (!inner) continue;
          if (tag === 'b' || tag === 'strong') out += `<strong>${inner}</strong>`;
          else if (tag === 'i' || tag === 'em') out += `<em>${inner}</em>`;
          else out += inner;
        }
      }
      return out;
    };
    const tag = node.tagName ? node.tagName.toLowerCase() : 'p';
    const html = walk(clone).replace(/\s+/g, ' ').trim();
    const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    if (/^h[1-6]$/.test(tag)) return { html: `<h4>${html}</h4>`, text };
    if (tag === 'li') return { html: `<p>• ${html}</p>`, text };
    return { html: `<p>${html}</p>`, text };
  }

  function extractVisibleBookContent(bodyEl, scrollEl) {
    if (!bodyEl || !bodyEl.isConnected) return { html: '', text: '' };
    const scroller = (scrollEl && scrollEl.isConnected) ? scrollEl : bodyEl;
    const viewRect = scroller.getBoundingClientRect();
    const viewTop = viewRect.top + 4;
    const viewBot = viewRect.bottom - 4;
    const root = bodyEl.querySelector('.entry') || bodyEl;

    const allBlocks = [...root.querySelectorAll('p, li, h1, h2, h3, h4, h5, blockquote, tr, div')];
    const leafBlocks = allBlocks.filter(el => {
      if (el.closest('button, .nbtools, .editbar')) return false;
      if (el.querySelector('p, li, h1, h2, h3, h4, h5, blockquote, tr')) return false;
      if (el.tagName.toLowerCase() === 'div' && el.querySelector('div')) return false;
      return !!(el.textContent || '').trim();
    });

    const visible = [];
    const MAX_SLIDE_CHARS = 340;
    let totalChars = 0;

    if (bookCtx && bookCtx.activeEl && bookCtx.activeEl.isConnected) {
      const cleaned = sanitizeBookBlockHtml(bookCtx.activeEl);
      if (cleaned) {
        return { html: cleaned.html, text: cleaned.text };
      }
    }

    if (leafBlocks.length) {
      for (const el of leafBlocks) {
        const r = el.getBoundingClientRect();
        if (r.height < 2) continue;
        if (r.bottom < viewTop || r.top > viewBot) continue;
        // If a single block is taller than the viewport or very long, slice a crisp PowerPoint-sized chunk by scroll progress
        const rawText = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (r.height > viewRect.height * 0.9 || rawText.length > MAX_SLIDE_CHARS + 120) {
          if (visible.length > 0) break;
          const fracStart = r.height > 10 ? Math.max(0, Math.min(0.88, (viewTop - r.top) / r.height)) : 0;
          let sIdx = Math.floor(rawText.length * fracStart);
          if (sIdx > 0) { const sp = rawText.indexOf(' ', sIdx); if (sp > 0 && sp - sIdx < 24) sIdx = sp + 1; }
          let eIdx = Math.min(rawText.length, sIdx + MAX_SLIDE_CHARS);
          if (eIdx < rawText.length) {
            const sp = rawText.lastIndexOf(' ', eIdx);
            if (sp > sIdx + 80) eIdx = sp;
          }
          const slice = rawText.slice(sIdx, eIdx).trim();
          if (slice) {
            const prefix = sIdx > 0 ? '…' : '';
            const suffix = eIdx < rawText.length ? '…' : '';
            visible.push({ html: `<p>${esc(prefix + slice + suffix)}</p>`, text: slice });
          }
          break;
        }
        const cleaned = sanitizeBookBlockHtml(el);
        if (!cleaned) continue;
        if (visible.length > 0 && totalChars + cleaned.text.length > MAX_SLIDE_CHARS) break;
        visible.push(cleaned);
        totalChars += cleaned.text.length;
        if (visible.length >= 2 || totalChars >= MAX_SLIDE_CHARS * 0.85) break;
      }
      if (!visible.length && leafBlocks[0]) {
        const cleaned = sanitizeBookBlockHtml(leafBlocks[0]);
        if (cleaned) visible.push(cleaned);
      }
    } else {
      const fullText = (root.textContent || '').replace(/\s+/g, ' ').trim();
      if (fullText) {
        const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
        const ratio = Math.max(0, Math.min(1, scroller.scrollTop / maxScroll));
        const chunkLen = Math.min(fullText.length, MAX_SLIDE_CHARS);
        let start = Math.floor(Math.max(0, fullText.length - chunkLen) * ratio);
        if (start > 0) { const sp = fullText.indexOf(' ', start); if (sp > 0 && sp - start < 24) start = sp + 1; }
        let end = Math.min(fullText.length, start + chunkLen);
        if (end < fullText.length) { const sp = fullText.lastIndexOf(' ', end); if (sp > start + 80) end = sp; }
        const slice = fullText.slice(start, end).trim();
        const prefix = start > 0 ? '…' : '';
        const suffix = end < fullText.length ? '…' : '';
        visible.push({ html: `<p>${esc(prefix + slice + suffix)}</p>`, text: slice });
      }
    }
    return {
      html: visible.map(x => x.html).join(''),
      text: visible.map(x => x.text).join(' '),
    };
  }

  function collectActiveSlide() {
    const p = prefs();
    if (bookCtx && bookCtx.bodyEl && bookCtx.bodyEl.isConnected) {
      const vis = extractVisibleBookContent(bookCtx.bodyEl, bookCtx.scrollEl);
      return {
        mode: 'book',
        heading: bookCtx.topic || 'Library',
        bible: bookCtx.modTitle || '',
        bookHtml: vis.html,
        verses: [],
        text: vis.text,
        template: p.template,
        fontScale: p.fontScale,
        showVerseNums: false,
        bgImage: p.bgImage || '',
        blank,
        audio: curAudio,
        updatedAt: Date.now(),
      };
    }
    const ref = (state && state.ref) || { b: 1, c: 1, v: 1 };
    const idx = (state && state.active) || 0;
    const bible = (typeof viewName === 'function' ? viewName(idx) : '') || '';
    const pane = document.querySelector(`.bv[data-i="${idx}"] .bvtext`) || document.querySelector('.bv .bvtext');
    const verses = [];
    if (pane) {
      const startV = Math.max(1, +ref.v || 1);
      for (let k = 0; k < p.rangeCount; k++) {
        const vNum = startV + k;
        const rows = [...pane.querySelectorAll(`[data-v="${vNum}"]`)];
        if (!rows.length) break;
        const parts = rows.map(r => cleanVerseNode(r)).filter(x => x.text);
        if (parts.length) {
          verses.push({
            v: vNum,
            text: parts.map(x => x.text).join(' '),
            html: parts.map(x => x.html).join(' '),
          });
        }
      }
    }
    const vStart = verses.length ? verses[0].v : (+ref.v || 1);
    const vEnd = verses.length ? verses[verses.length - 1].v : vStart;
    const bName = activeBookName(ref.b);
    const heading = vEnd > vStart ? `${bName} ${ref.c}:${vStart}–${vEnd}` : `${bName} ${ref.c}:${vStart}`;
    const showVerseNums = p.showVerseNums === 'on' ? true : (p.showVerseNums === 'off' ? false : verses.length > 1);
    return {
      heading,
      bible,
      verses,
      text: verses.map(x => x.text).join(' '),
      template: p.template,
      fontScale: p.fontScale,
      showVerseNums,
      bgImage: p.bgImage || '',
      blank,
      audio: curAudio,
      updatedAt: Date.now(),
    };
  }

  function shouldRouteAudio() {
    return !!(live && prefs().tvAudio && hostTv() && typeof hostTv().setAudio === 'function');
  }

  function stopAudio() {
    if (audioCancel) { const fn = audioCancel; audioCancel = null; fn(); }
    prefetchJob = null;
    curAudio = null;
    const tv = hostTv();
    if (tv && live) {
      if (tv.setAudio) tv.setAudio('', null).catch(() => {});
      pushSlide();
    }
    renderPill();
  }

  function prefetchVerseAudio(text, v, c) {
    if (!shouldRouteAudio() || !text) return;
    const key = `${text}|${(v && v.voiceURI) || ''}|${(c && c.rate) || 1}`;
    if (prefetchJob && prefetchJob.key === key) return;
    prefetchJob = {
      key,
      promise: synthVerseWav(text, v, c).catch(() => null),
    };
  }

  async function synthVerseWav(text, v, c) {
    // 1. Desktop Electron Piper or Android native Piper/System TTS bridge
    if (window.api && typeof api.ttsSynthWav === 'function') {
      const r = await api.ttsSynthWav({
        text,
        voiceURI: v && v.voiceURI,
        rawVoice: v && (v.rawVoice || v.name),
        backend: v && v.backend,
        lang: v && v.lang,
        rate: (c && c.rate) || 1,
        pitch: (c && c.pitch) || 1,
        volume: c && c.volume != null ? c.volume : 1,
      });
      if (r && r.ok && r.path) return r.path;
    }
    return null;
  }

  async function playVerseAudio(text, v, c) {
    const tv = hostTv();
    if (!tv || !live || !tv.setAudio) return;
    if (audioCancel) { const fn = audioCancel; audioCancel = null; fn(); }
    clearTimeout(pushTimer);
    const id = `a${Date.now()}_${++audioSeq}`;
    const key = `${text}|${(v && v.voiceURI) || ''}|${(c && c.rate) || 1}`;
    let wavPath = null;
    if (prefetchJob && prefetchJob.key === key) {
      const job = prefetchJob;
      prefetchJob = null;
      wavPath = await job.promise;
    }
    if (!wavPath) wavPath = await synthVerseWav(text, v, c).catch(() => null);
    if (!wavPath) return;
    await tv.setAudio(id, wavPath).catch(() => {});
    curAudio = { id, url: `/audio/${id}.wav` };
    await pushSlide();

    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearInterval(poll);
        clearTimeout(wd);
        if (audioCancel === finish) audioCancel = null;
        resolve();
      };
      audioCancel = finish;
      const maxMs = Math.max(15000, Math.min(90000, Math.round(String(text || '').length * 165 / ((c && c.rate) || 1))));
      const wd = setTimeout(finish, maxMs);
      const poll = setInterval(async () => {
        if (!live) return finish();
        try {
          const st = await tv.status();
          if (st && st.doneAudioId === id) finish();
        } catch (_) {}
      }, 60);
    });
  }

  async function pushSlide() {
    const tv = hostTv();
    if (!tv || !live) return;
    try {
      const slide = collectActiveSlide();
      await tv.update(slide);
      renderPill(slide.heading);
    } catch (_) { /* ignore transient send errors */ }
  }

  function onActiveVerseChanged() {
    bookCtx = null;
    if (!live) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushSlide, 40);
  }

  function onBookTopicChanged(ctx) {
    if (!ctx || !ctx.bodyEl) return;
    bookCtx = {
      modId: ctx.modId || (bookCtx && bookCtx.modId) || null,
      topic: String(ctx.topic || '').trim() || 'Library',
      modTitle: String(ctx.modTitle || '').trim(),
      bodyEl: ctx.bodyEl,
      scrollEl: ctx.scrollEl || ctx.bodyEl,
      activeEl: null,
    };
    if (!live) return;
    clearTimeout(bookScrollTimer);
    bookScrollTimer = setTimeout(pushSlide, 60);
  }

  function onBookScrolled(ctx) {
    if (!live) return;
    if (ctx && ctx.bodyEl) {
      bookCtx = {
        modId: ctx.modId || (bookCtx && bookCtx.modId) || null,
        topic: String(ctx.topic || (bookCtx && bookCtx.topic) || '').trim() || 'Library',
        modTitle: String(ctx.modTitle || (bookCtx && bookCtx.modTitle) || '').trim(),
        bodyEl: ctx.bodyEl,
        scrollEl: ctx.scrollEl || ctx.bodyEl,
        activeEl: null,
      };
    } else if (bookCtx) {
      bookCtx.activeEl = null;
    }
    if (!bookCtx) return;
    clearTimeout(bookScrollTimer);
    bookScrollTimer = setTimeout(pushSlide, 100);
  }

  function onBookParagraphSpoken(el) {
    if (!live || !bookCtx) return;
    bookCtx.activeEl = (el && el.isConnected) ? el : null;
    clearTimeout(bookScrollTimer);
    pushSlide();
  }

  function clearBookMode() {
    if (!bookCtx) return;
    bookCtx = null;
    if (live) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(pushSlide, 60);
    }
  }

  async function startPresenting() {
    const tv = hostTv();
    if (!tv) {
      if (typeof flashMsg === 'function') flashMsg('TV presentation is not available on this host.');
      return null;
    }
    try {
      serverInfo = await tv.start({ port: 8765 });
      live = true;
      blank = false;
      await pushSlide();
      renderPill();
      renderModalBody();
      if (typeof flashMsg === 'function' && serverInfo && serverInfo.primaryUrl) {
        flashMsg(`Presenting to TV at ${serverInfo.primaryUrl}`);
      }
      return serverInfo;
    } catch (e) {
      if (typeof flashMsg === 'function') flashMsg('Could not start TV server: ' + (e && e.message || e));
      return null;
    }
  }

  async function stopPresenting() {
    const tv = hostTv();
    live = false;
    blank = false;
    serverInfo = null;
    if (tv) { try { await tv.stop(); } catch (_) {} }
    renderPill();
    renderModalBody();
    if (typeof flashMsg === 'function') flashMsg('Stopped TV presentation');
  }

  function stepVerse(delta) {
    if (bookCtx && window.TimotheosModules && typeof TimotheosModules.stepTopic === 'function') {
      TimotheosModules.stepTopic(delta > 0 ? 1 : -1);
      return;
    }
    const idx = (state && state.active) || 0;
    const pane = document.querySelector(`.bv[data-i="${idx}"] .bvtext`) || document.querySelector('.bv .bvtext');
    if (!pane || !state || !state.ref) return;
    const p = prefs();
    const curV = +state.ref.v || 1;
    const targetV = curV + (delta > 0 ? p.rangeCount : -p.rangeCount);
    if (pane.querySelector(`[data-v="${targetV}"]`)) {
      if (typeof selectVerse === 'function') selectVerse(targetV, true);
    } else if (delta > 0 && pane.querySelector(`[data-v="${curV + 1}"]`)) {
      if (typeof selectVerse === 'function') selectVerse(curV + 1, true);
    } else if (delta < 0 && curV > 1 && pane.querySelector(`[data-v="${Math.max(1, targetV)}"]`)) {
      if (typeof selectVerse === 'function') selectVerse(Math.max(1, targetV), true);
    } else if (typeof step === 'function') {
      step(delta > 0 ? 1 : -1);
    }
  }

  function renderPill(refText) {
    if (!live) {
      if (pillEl) { pillEl.remove(); pillEl = null; }
      return;
    }
    if (!pillEl) {
      pillEl = document.createElement('div');
      pillEl.id = 'tvLivePill';
      pillEl.className = 'tv-live-pill';
      pillEl.setAttribute('role', 'region');
      pillEl.setAttribute('aria-label', 'TV presentation controls');
      document.body.appendChild(pillEl);
    }
    const p = prefs();
    const heading = refText || collectActiveSlide().heading || 'TV Live';
    const speaking = !!(window.TimotheosSpeech && TimotheosSpeech.isSpeaking && TimotheosSpeech.isSpeaking());
    pillEl.classList.toggle('is-blank', blank);
    pillEl.innerHTML = `
      <div class="tvp-row-top">
        <span class="tvp-status"><span class="tvp-dot"></span>${blank ? 'BLANK' : 'TV LIVE'}</span>
        <span class="tvp-ref" title="Currently shown on TV">${esc(heading)}</span>
        <button type="button" class="tvp-btn tvp-ico" data-act="cfg" title="TV address &amp; templates" aria-label="TV settings">⚙</button>
        <button type="button" class="tvp-btn tvp-stop" data-act="stop" title="Stop presenting" aria-label="Stop presenting">■ Stop</button>
      </div>
      <div class="tvp-row-btns">
        <button type="button" class="tvp-btn tvp-nav" data-act="prev" title="${bookCtx ? 'Previous topic' : 'Previous verse'}">◀</button>
        <button type="button" class="tvp-btn tvp-nav" data-act="next" title="${bookCtx ? 'Next topic' : 'Next verse'}">▶</button>
        <button type="button" class="tvp-btn${speaking ? ' on' : ''}" data-act="speak" title="${speaking ? 'Stop Read Aloud' : 'Read aloud on TV'}">${speaking ? '🔊 Stop' : '🔊 Read'}</button>
        <button type="button" class="tvp-btn" data-act="range" title="Verses per slide (tap to cycle 1 / 2 / 3)">${p.rangeCount}v</button>
        <button type="button" class="tvp-btn${blank ? ' on' : ''}" data-act="blank" title="${blank ? 'Show slide on TV' : 'Blank TV screen'}">${blank ? 'Show' : 'Blank'}</button>
      </div>
    `;
    pillEl.onclick = e => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'speak') {
        if (window.TimotheosSpeech) {
          if (TimotheosSpeech.isSpeaking && TimotheosSpeech.isSpeaking()) TimotheosSpeech.stop();
          else if (bookCtx && bookCtx.bodyEl && TimotheosSpeech.speakTopic) TimotheosSpeech.speakTopic(null, bookCtx.bodyEl, bookCtx.modId || null);
          else if (TimotheosSpeech.speakView) TimotheosSpeech.speakView((state && state.active) || 0, null);
        }
      }
      else if (a === 'prev') stepVerse(-1);
      else if (a === 'next') stepVerse(1);
      else if (a === 'range') savePrefs({ rangeCount: (prefs().rangeCount % 3) + 1 });
      else if (a === 'blank') { blank = !blank; pushSlide(); renderPill(); }
      else if (a === 'cfg') openModal();
      else if (a === 'stop') stopPresenting();
    };
  }

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const maxW = 1280, maxH = 720;
          let w = img.naturalWidth || maxW, h = img.naturalHeight || maxH;
          const r = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * r));
          h = Math.max(1, Math.round(h * r));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const ctx = cv.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(cv.toDataURL('image/jpeg', 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderModalBody() {
    if (!modalEl) return;
    const p = prefs();
    const tv = hostTv();
    const canLocalWin = !!(tv && typeof tv.openLocal === 'function');
    const url = serverInfo && serverInfo.primaryUrl ? serverInfo.primaryUrl : '';
    const extraUrls = (serverInfo && Array.isArray(serverInfo.urls) ? serverInfo.urls : []).filter(u => u !== url);
    const body = modalEl.querySelector('.tv-modal-body');
    if (!body) return;
    body.innerHTML = `
      <div class="tv-hero">
        <div class="tv-hero-row">
          <div>
            <div class="tv-hero-title">${live ? 'Presenting on local Wi-Fi' : 'Present verses to any Smart TV'}</div>
            <div class="tv-hero-sub">${live
              ? 'Open this address in your Smart TV browser (and bookmark it). Every verse you tap appears immediately.'
              : 'Connect your phone or PC and Smart TV to the same Wi-Fi. No TV app needed — 100% offline.'}</div>
          </div>
          <button type="button" class="tv-primary${live ? ' stop' : ''}" id="tvToggleBtn">${live ? '■ Stop Presenting' : '▶ Start Presenting'}</button>
        </div>
        ${live && url ? `
          <div class="tv-url-box">
            <code id="tvUrlCode">${esc(url)}</code>
            <button type="button" class="tv-sec-btn" id="tvCopyUrlBtn">Copy</button>
            ${canLocalWin ? `<button type="button" class="tv-sec-btn" id="tvOpenWinBtn" title="Open a fullscreen Presenter window for a 2nd monitor or HDMI projector">Open Presenter Window</button>` : ''}
          </div>
          ${extraUrls.length ? `<div class="tv-extra-urls">Other local addresses: ${extraUrls.map(u => `<code>${esc(u)}</code>`).join(' · ')}</div>` : ''}
        ` : ''}
      </div>

      <div class="tv-sec">
        <div class="tv-sec-lbl">Background Template</div>
        <div class="tv-tpl-grid">
          ${TEMPLATES.map(t => `
            <button type="button" class="tv-tpl-card${p.template === t.id && !p.bgImage ? ' on' : ''}" data-tpl="${t.id}" style="background:${t.bg}">
              <span class="tv-tpl-head" style="color:${t.head}">John 3:16</span>
              <span class="tv-tpl-line" style="color:${t.fg}">For God so loved the world…</span>
              <span class="tv-tpl-name">${esc(t.name)}</span>
            </button>
          `).join('')}
        </div>
        <div class="tv-bg-row">
          <label class="tv-sec-btn tv-file-lbl">
            Choose Custom Background Image…
            <input type="file" id="tvBgFile" accept="image/*" hidden>
          </label>
          ${p.bgImage ? `<button type="button" class="tv-sec-btn" id="tvBgClear">Clear Custom Image</button><span class="tv-bg-ok">Custom image active</span>` : ''}
        </div>
      </div>

      <div class="tv-sec tv-opts-grid">
        <div class="tv-opt">
          <div class="tv-sec-lbl">Verses per slide</div>
          <div class="tv-seg">
            ${[1, 2, 3].map(n => `<button type="button" class="${p.rangeCount === n ? 'on' : ''}" data-range="${n}">${n === 1 ? '1 verse' : n + ' verses'}</button>`).join('')}
          </div>
        </div>
        <div class="tv-opt">
          <div class="tv-sec-lbl">Text size</div>
          <div class="tv-seg">
            <button type="button" data-fstep="-0.1">A−</button>
            <button type="button" data-freset="1">${Math.round(p.fontScale * 100)}%</button>
            <button type="button" data-fstep="0.1">A+</button>
          </div>
        </div>
        <div class="tv-opt">
          <div class="tv-sec-lbl">Verse numbers</div>
          <div class="tv-seg">
            <button type="button" class="${p.showVerseNums === 'auto' ? 'on' : ''}" data-vnum="auto">Auto (2+)</button>
            <button type="button" class="${p.showVerseNums === 'on' ? 'on' : ''}" data-vnum="on">Always</button>
            <button type="button" class="${p.showVerseNums === 'off' ? 'on' : ''}" data-vnum="off">Hide</button>
          </div>
        </div>
      </div>

      <div class="tv-sec tv-audio-row">
        <label class="tv-chk">
          <input type="checkbox" id="tvAudioChk" ${p.tvAudio ? 'checked' : ''}>
          <span><strong>Play Read Aloud on TV speakers</strong> — when you tap Read Aloud, the TV reads each verse aloud and advances automatically (tap <em>Enable TV Sound</em> once on the TV).</span>
        </label>
      </div>
    `;

    const toggleBtn = body.querySelector('#tvToggleBtn');
    if (toggleBtn) toggleBtn.onclick = () => (live ? stopPresenting() : startPresenting());
    const copyBtn = body.querySelector('#tvCopyUrlBtn');
    if (copyBtn) copyBtn.onclick = () => {
      if (window.api && api.copyText) api.copyText(url);
      else if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
      if (typeof flashMsg === 'function') flashMsg('Copied TV address: ' + url);
    };
    const openWinBtn = body.querySelector('#tvOpenWinBtn');
    if (openWinBtn && canLocalWin) openWinBtn.onclick = () => tv.openLocal().catch(() => {});

    body.querySelectorAll('[data-tpl]').forEach(btn => {
      btn.onclick = () => { savePrefs({ template: btn.dataset.tpl, bgImage: '' }); renderModalBody(); };
    });
    const bgFile = body.querySelector('#tvBgFile');
    if (bgFile) bgFile.onchange = async () => {
      const f = bgFile.files && bgFile.files[0];
      if (!f) return;
      try {
        const dataUrl = await compressImageFile(f);
        savePrefs({ bgImage: dataUrl });
        renderModalBody();
      } catch (e) {
        if (typeof flashMsg === 'function') flashMsg('Could not load background image.');
      }
    };
    const bgClear = body.querySelector('#tvBgClear');
    if (bgClear) bgClear.onclick = () => { savePrefs({ bgImage: '' }); renderModalBody(); };

    body.querySelectorAll('[data-range]').forEach(btn => {
      btn.onclick = () => { savePrefs({ rangeCount: +btn.dataset.range }); renderModalBody(); };
    });
    body.querySelectorAll('[data-fstep]').forEach(btn => {
      btn.onclick = () => {
        const next = Math.max(0.7, Math.min(1.4, Math.round((prefs().fontScale + parseFloat(btn.dataset.fstep)) * 10) / 10));
        savePrefs({ fontScale: next });
        renderModalBody();
      };
    });
    const fReset = body.querySelector('[data-freset]');
    if (fReset) fReset.onclick = () => { savePrefs({ fontScale: 1 }); renderModalBody(); };
    body.querySelectorAll('[data-vnum]').forEach(btn => {
      btn.onclick = () => { savePrefs({ showVerseNums: btn.dataset.vnum }); renderModalBody(); };
    });
    const audioChk = body.querySelector('#tvAudioChk');
    if (audioChk) audioChk.onchange = () => savePrefs({ tvAudio: audioChk.checked });
  }

  function closeModal() {
    if (modalEl) { modalEl.remove(); modalEl = null; }
  }

  async function openModal() {
    const tv = hostTv();
    if (tv && typeof tv.status === 'function') {
      try {
        const st = await tv.status();
        if (st && st.running) { live = true; serverInfo = st; renderPill(); }
      } catch (_) {}
    }
    if (modalEl) { renderModalBody(); return; }
    modalEl = document.createElement('div');
    modalEl.id = 'tvPresentModal';
    modalEl.className = 'tv-modal-backdrop';
    modalEl.innerHTML = `
      <div class="tv-modal" role="dialog" aria-label="Present to Smart TV">
        <div class="tv-modal-head">
          <h3>Present to Smart TV / Projector</h3>
          <button type="button" class="tv-close" aria-label="Close">×</button>
        </div>
        <div class="tv-modal-body"></div>
      </div>
    `;
    modalEl.addEventListener('click', e => { if (e.target === modalEl) closeModal(); });
    modalEl.querySelector('.tv-close').onclick = closeModal;
    document.body.appendChild(modalEl);
    renderModalBody();
  }

  window.addEventListener('tw-tts', () => { if (live) renderPill(); });

  window.TimotheosTv = {
    openModal,
    closeModal,
    startPresenting,
    stopPresenting,
    onActiveVerseChanged,
    onBookTopicChanged,
    onBookScrolled,
    onBookParagraphSpoken,
    clearBookMode,
    shouldRouteAudio,
    playVerseAudio,
    prefetchVerseAudio,
    stopAudio,
    isLive: () => live,
    TEMPLATES,
  };
})();
