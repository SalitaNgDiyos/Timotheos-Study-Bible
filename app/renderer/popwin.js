// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Bro. Ed
/* Pop out: a panel moves into a window of its own that can go anywhere on the screen (another monitor too).
 * The main window keeps the list (settings.popWindows: label, panel, Bible, place and size) and opens them again at the
 * next start. Closing a popped-out window just closes it. The popped-out window itself is index.html?pop=<panel>: it
 * shows only that panel, and its requests go to the main window's engine (tauri-shim/host.js). */
'use strict';
if (/[?&]pop=/.test(location.search)) document.documentElement.classList.add('popwin');
const TimotheosPop = (() => {
  const POP_LOCAL_KEYS = new Set(['dock', 'views', 'openBibles', 'activeView', 'bookViews', 'extraPanels', 'libState', 'popWindows', 'androidUi', 'layoutStripPos']);
  const H = () => window.TimotheosHost || {};
  const isPop = () => !!H().pop;
  const list = () => (Array.isArray(state.settings.popWindows) ? state.settings.popWindows : []).filter(x => x && x.label && x.panel);
  const store = l => save({ popWindows: l });
  const urlOf = e => 'index.html?' + new URLSearchParams({
    pop: e.panel,
    ...(e.bible ? { bible: e.bible } : {}),
    ...(e.bmMod ? { bmMod: e.bmMod } : {}),
    ...(e.bmTid != null && e.bmTid !== '' ? { bmTid: String(e.bmTid) } : {}),
    ...(e.bmSide === false ? { bmSide: '0' } : {}),
    ...(e.ref ? { b: e.ref.b, c: e.ref.c, v: e.ref.v } : {})
  }).toString();
  const can = () => !!(H().openPopWindow) && !document.documentElement.classList.contains('mobile') && !isPop();

  function stripLocalPatch(patch) {
    if (!patch || typeof patch !== 'object') return null;
    if (!isPop()) return patch;
    const out = {};
    let n = 0;
    for (const [k, v] of Object.entries(patch)) {
      if (POP_LOCAL_KEYS.has(k)) continue;
      out[k] = v;
      n++;
    }
    return n ? out : null;
  }

  function mergeRemoteSettings(cur, incoming) {
    if (!incoming || typeof incoming !== 'object') return cur;
    const merged = Object.assign({}, cur || {}, incoming);
    if (isPop() && cur && typeof cur === 'object') {
      for (const k of POP_LOCAL_KEYS) {
        if (Object.prototype.hasOwnProperty.call(cur, k)) merged[k] = cur[k];
        else delete merged[k];
      }
    }
    return merged;
  }

  /** move a panel out of the main window into a window of its own */
  async function popOut(id) {
    if (!can()) return false;
    const e = { label: 'pop-' + Date.now().toString(36), panel: id };
    const m = /^bv(\d+)$/.exec(id);
    const bm = /^bm(\d+)$/.exec(id);
    if (m) {
      const i = +m[1], v = (state.settings.views || [])[i];
      if (!v) return false;
      e.bible = v.bible;
      e.ref = { ...(i === state.active ? state.ref : (v.linked || !v.ref ? state.linkRef || state.ref : v.ref)) };
    } else if (bm) {
      const bv = (state.settings.bookViews || [])[+bm[1]];
      if (!bv) return false;
      if (bv.mod) e.bmMod = bv.mod;
      if (bv.tid != null && bv.tid !== '') e.bmTid = bv.tid;
      if (bv.sideOpen === false) e.bmSide = false;
      e.ref = { b: state.ref.b, c: state.ref.c, v: state.ref.v };
    } else {
      e.ref = { b: state.ref.b, c: state.ref.c, v: state.ref.v };
    }
    const r = window.TimotheosDock && TimotheosDock.rectOf ? TimotheosDock.rectOf(id) : null;
    const origRect = window.TimotheosDock && TimotheosDock.areaRectOf ? TimotheosDock.areaRectOf(id) : null;
    if (origRect) e.origRect = origRect;
    e.w = r ? Math.max(420, Math.round(r.width)) : 520; e.h = r ? Math.max(420, Math.round(r.height)) : 640;
    store([...list(), e]);
    await H().openPopWindow(e.label, urlOf(e), e);
    // the panel leaves the main window: its place stays empty (nothing else grows)
    if (m) { if (window.TimotheosCloseView) window.TimotheosCloseView(+m[1]); }
    else if (bm) { if (window.TimotheosBookViews && TimotheosBookViews.close) TimotheosBookViews.close(+bm[1]); }
    else if (window.TimotheosDock) TimotheosDock.hide(id);
    return true;
  }
  /** from the popped-out windows: where they are now, that they were closed, or re-docked into main */
  async function onMessage(msg) {
    if (isPop()) return;
    const l = list(); const k = l.findIndex(x => x.label === msg.label);
    if (msg.t === 'dockBack') {
      const entry = k >= 0 ? l[k] : null;
      if (k >= 0) { l.splice(k, 1); store(l); }
      const panel = msg.panel || (entry && entry.panel) || '';
      const bible = msg.bible || (entry && entry.bible) || '';
      const bmMod = msg.bmMod || (entry && entry.bmMod) || '';
      const bmTid = msg.bmTid != null ? msg.bmTid : (entry && entry.bmTid != null ? entry.bmTid : null);
      const D = window.TimotheosDock;
      let freeRect = (entry && entry.origRect && D && D.findFreeRect)
        ? D.findFreeRect(entry.origRect) : null;
      if (!freeRect && D && D.findAvailableSpaces) {
        const spaces = D.findAvailableSpaces();
        if (spaces && spaces.length) freeRect = { x0: spaces[0].x0, y0: spaces[0].y0, x1: spaces[0].x1, y1: spaces[0].y1 };
      }
      if (/^bv\d+$/.test(panel) || bible) {
        if (window.addView) {
          const target = freeRect || (D && D.askPlaceRect ? await D.askPlaceRect('Bible View', 'book') : null);
          await window.addView(bible || undefined, target || undefined);
        }
      } else if (/^bm\d+$/.test(panel) || bmMod) {
        if (window.TimotheosBookViews && TimotheosBookViews.add) {
          const target = freeRect || (D && D.askPlaceRect ? await D.askPlaceRect('Book Module', 'library') : null);
          const idx = await TimotheosBookViews.add(bmMod || null, target || undefined);
          if (bmMod && bmTid != null && TimotheosBookViews.openModule) await TimotheosBookViews.openModule(idx, bmMod, bmTid, false);
        }
      } else if (panel && D) {
        if (freeRect && D.placeInSpace && D.placeInSpace(panel, freeRect)) return;
        const ok = D.show ? await D.show(panel) : false;
        if (!ok && D.show) await D.show(panel, { quiet: true });
      }
      return;
    }
    if (k < 0) return;
    if (msg.t === 'closed') { l.splice(k, 1); store(l); return; }
    if (msg.t === 'bounds') { l[k] = { ...l[k], x: msg.x, y: msg.y, w: msg.w, h: msg.h }; store(l); }
  }
  /** from inside a popped-out window: move this panel back into the main window and close the pop-out */
  function dockBack() {
    if (!isPop() || !H().dockBackPopWindow) return false;
    const q = new URLSearchParams(location.search);
    const panel = q.get('pop') || '';
    const label = q.get('poplabel') || '';
    const payload = { label, panel };
    if (/^bv\d+$/.test(panel) || q.get('bible')) {
      payload.bible = (state.settings && state.settings.views && state.settings.views[0] && state.settings.views[0].bible) || q.get('bible') || '';
    } else if (/^bm\d+$/.test(panel) || q.get('bmMod')) {
      const bv = state.settings && state.settings.bookViews && state.settings.bookViews[0];
      payload.bmMod = (bv && bv.mod) || q.get('bmMod') || '';
      if (bv && bv.tid != null) payload.bmTid = bv.tid;
    }
    H().dockBackPopWindow(payload);
    return true;
  }
  /** snapshot current popped-out windows so a saved layout can restore them */
  function snapshot() {
    return list().map(e => Object.assign({}, e, e.ref ? { ref: Object.assign({}, e.ref) } : {}, e.origRect ? { origRect: Object.assign({}, e.origRect) } : {}));
  }
  /** switch popped-out windows when switching layouts: close previous layout's pop-outs and open the new layout's pop-outs */
  async function syncForLayout(nextPops) {
    if (!can()) return;
    const next = (Array.isArray(nextPops) ? nextPops : []).filter(x => x && x.label && x.panel);
    if (H().closeAllPopWindows) {
      try { await H().closeAllPopWindows(); } catch (_) {}
    }
    store(next);
    for (const e of next) {
      try { await H().openPopWindow(e.label, urlOf(e), e); } catch (_) {}
    }
  }
  /** at the start of the main window: the windows that were open last time come back where they were */
  function restore() {
    if (!can()) return;
    for (const e of list()) H().openPopWindow(e.label, urlOf(e), e);
  }

  /* ---- inside a popped-out window ---- */
  const OTHERS = ['tree', 'cmt', 'lib', 'study', 'search', 'bsearch', 'par'];
  /** the settings of a popped-out window: only its own panel, its own Bible and place (kept in this window only) */
  function adjustSettings(st) {
    const q = new URLSearchParams(location.search), panel = q.get('pop'), bible = q.get('bible');
    const bmMod = q.get('bmMod'), bmTid = q.get('bmTid'), bmSide = q.get('bmSide');
    const isBm = /^bm\d+$/.test(panel || '') || !!bmMod;
    const ref = q.get('b') ? { b: +q.get('b'), c: +q.get('c') || 1, v: +q.get('v') || 1 } : null;
    if (ref) st.ref = ref;
    const vs = (st.views || []).filter(v => v && v.bible);
    if (bible) st.views = [{ bible, linked: true }];
    else st.views = vs.length ? [{ ...vs[0], linked: true }] : vs;
    st.openBibles = st.views.map(v => v.bible); st.activeView = 0;
    if (isBm) {
      const origBm = /^bm(\d+)$/.test(panel || '') ? (st.bookViews || [])[+panel.slice(2)] : null;
      const mod = bmMod || (origBm && origBm.mod) || null;
      const tid = bmTid != null && bmTid !== '' ? (isNaN(+bmTid) ? bmTid : +bmTid) : (origBm && origBm.tid != null ? origBm.tid : null);
      const sideOpen = bmSide === '0' ? false : (bmSide === '1' ? true : (origBm && origBm.sideOpen === false ? false : true));
      st.bookViews = [{ mod, tid, sideOpen }];
    } else {
      st.bookViews = [];
    }
    const show = bible ? 'bv0' : (isBm ? 'bm0' : panel);
    st.dock = { v: 3, areas: [{ x0: 0, y0: 0, x1: 4, y1: 3, panels: [show], active: show }], floats: [], hidden: OTHERS.filter(x => x !== show).concat(bible ? [] : ['bv0']) };
    st.popWindows = [];
    st.extraPanels = [];
    st.layoutStripPos = 'off';
    return st;
  }
  function afterInit() {
    if (!isPop()) return;
    const q = new URLSearchParams(location.search), panel = q.get('pop');
    const isBm = /^bm\d+$/.test(panel || '') || !!q.get('bmMod');
    const show = q.get('bible') ? 'bv0' : (isBm ? 'bm0' : panel);
    const allIds = (window.TimotheosDock && TimotheosDock.panels) ? TimotheosDock.panels().map(p => p.id) : OTHERS;
    for (const id of allIds) if (id !== show && window.TimotheosDock && TimotheosDock.isVisible(id)) TimotheosDock.hide(id);
    const name = { tree: 'Bible Tree', cmt: 'Commentary', lib: 'Library', study: 'My Study', search: 'Bible search', bsearch: 'Book search', par: 'Parallel Bibles' }[show];
    const setT = () => {
      const bmTitle = /^bm\d+$/.test(show) && window.TimotheosDock && TimotheosDock.panel(show) ? TimotheosDock.panel(show).title : null;
      const inf = state.infos && state.infos.get(q.get('bible'));
      document.title = (bmTitle || name || (inf ? inf.abbr || inf.title : 'Bible')) + ' – Timotheos';
    };
    setT(); setTimeout(setT, 1500);
  }
  window.addEventListener('timotheos:popmsg', e => { if (e && e.detail) onMessage(e.detail); });
  return { popOut, dockBack, onMessage, restore, snapshot, syncForLayout, adjustSettings, afterInit, stripLocalPatch, mergeRemoteSettings, isPop, can };
})();
window.TimotheosPop = TimotheosPop;
