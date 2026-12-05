/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* Animated mobile startup splash screen for Timotheos:
 * - Light-skinned app: Calligraphic Ink on Parchment (#faf7f0), 50% zoom, 1x speed, Solar Gold rising sunrays
 * - Dark-skinned app:  Luminous Veil on Obsidian (#0d0f13), 50% zoom, 1x speed, Dawn Amber rising sunrays
 * Sequence (3.6s): C-curve eagle-to-dove swoop -> 3-flap bobbing hover -> vertex morph into 3/4 sideways open Bible
 * (1/3 wordmark width) -> curling cigar smoke synchronized with fine upper-half rising sunrays behind Timotheos. */
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const DURATION = 3.6;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOutCubic = t => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };

  // C-shaped flight curve around "Timotheos" centered at (400, 244)
  const PATH = {
    p0: { x: 525, y: 86 },
    p1: { x: 205, y: 52 },
    p2: { x: 96,  y: 304 },
    p3: { x: 400, y: 286 }
  };

  function evalBezier(t) {
    const u = 1 - t;
    const tt = t * t, uu = u * u;
    const uuu = uu * u, ttt = tt * t;
    const x = uuu * PATH.p0.x + 3 * uu * t * PATH.p1.x + 3 * u * tt * PATH.p2.x + ttt * PATH.p3.x;
    const y = uuu * PATH.p0.y + 3 * uu * t * PATH.p1.y + 3 * u * tt * PATH.p2.y + ttt * PATH.p3.y;
    const dx = 3 * uu * (PATH.p1.x - PATH.p0.x) + 6 * u * t * (PATH.p2.x - PATH.p1.x) + 3 * tt * (PATH.p3.x - PATH.p2.x);
    const dy = 3 * uu * (PATH.p1.y - PATH.p0.y) + 6 * u * t * (PATH.p2.y - PATH.p1.y) + 3 * tt * (PATH.p3.y - PATH.p2.y);
    return { x, y, dx, dy, angle: Math.atan2(dy, dx) * 180 / Math.PI };
  }

  const ARC_SAMPLES = 160;
  const arcTable = [];
  let totalArcLen = 0;
  {
    let prev = evalBezier(0);
    arcTable.push({ t: 0, s: 0 });
    for (let i = 1; i <= ARC_SAMPLES; i++) {
      const t = i / ARC_SAMPLES;
      const cur = evalBezier(t);
      totalArcLen += Math.hypot(cur.x - prev.x, cur.y - prev.y);
      arcTable.push({ t, s: totalArcLen });
      prev = cur;
    }
  }

  function tAtArcFraction(frac) {
    const target = clamp(frac, 0, 1) * totalArcLen;
    let lo = 0, hi = ARC_SAMPLES;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arcTable[mid].s < target) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) return 0;
    const a = arcTable[lo - 1], b = arcTable[lo];
    const r = (target - a.s) / Math.max(1e-6, b.s - a.s);
    return lerp(a.t, b.t, r);
  }

  // Sculpted Eagle (doveBlend = 0) -> Dove (doveBlend = 1) silhouette with fanned tail
  function buildBirdPaths(flapPhase, morphT, doveBlend) {
    const e = 1 - clamp(doveBlend, 0, 1);
    const amp = (1 - smoothstep(0.0, 0.72, morphT));
    const w1 = Math.sin(flapPhase) * amp;
    const w2 = Math.sin(flapPhase - 0.58) * amp;

    const tailSpread = lerp(1.0, 0.35, morphT);
    const tailX = lerp(-20.5, -28.0, e);
    const tailTopY = lerp(-3.0, -8.5, e) * tailSpread;
    const tailBotY = lerp(5.2, 9.6, e) * tailSpread;

    const beakTipX = lerp(16.2, 22.8, e);
    const beakTipY = lerp(-1.2, 3.4, e);
    const hookTopX = lerp(15.2, 23.4, e);
    const hookTopY = lerp(-2.4, -1.8, e);
    const browX    = lerp(11.4, 15.8, e);
    const browY    = lerp(-4.2, -6.2, e);
    const napeX    = lerp(8.4, 9.5, e);
    const napeY    = lerp(-2.6, -4.4, e);
    const chestY   = lerp(3.5, 6.0, e);
    const throatX  = lerp(14.0, 18.8, e);
    const throatY  = lerp(-0.2, 1.4, e);

    const bodyPath = [
      `M ${beakTipX.toFixed(2)} ${beakTipY.toFixed(2)}`,
      `C ${hookTopX.toFixed(2)} ${hookTopY.toFixed(2)}, ${browX.toFixed(2)} ${browY.toFixed(2)}, ${napeX.toFixed(2)} ${napeY.toFixed(2)}`,
      `C 4.8 ${lerp(-1.1, -2.6, e).toFixed(2)}, 0.5 ${lerp(-1.2, -2.4, e).toFixed(2)}, -4.5 ${lerp(-0.8, -1.6, e).toFixed(2)}`,
      `C -10.5 -0.2, -16.8 ${lerp(0.6, -2.2, e).toFixed(2)}, ${tailX.toFixed(2)} ${tailTopY.toFixed(2)}`,
      `C ${(tailX - 1.4).toFixed(2)} ${(lerp(0.4, 0.8, e) * tailSpread).toFixed(2)}, ${(tailX - 0.2).toFixed(2)} ${(lerp(3.6, 5.8, e) * tailSpread).toFixed(2)}, ${(tailX + 2.6).toFixed(2)} ${tailBotY.toFixed(2)}`,
      `C -15.5 ${lerp(3.4, 5.8, e).toFixed(2)}, -9.0 ${lerp(3.0, 5.4, e).toFixed(2)}, -2.8 ${lerp(3.4, 5.8, e).toFixed(2)}`,
      `C 3.8 ${chestY.toFixed(2)}, 10.2 ${lerp(2.2, 4.0, e).toFixed(2)}, ${throatX.toFixed(2)} ${throatY.toFixed(2)}`,
      `C ${lerp(15.2, 20.6, e).toFixed(2)} ${lerp(-0.7, 1.6, e).toFixed(2)}, ${lerp(15.8, 21.8, e).toFixed(2)} ${lerp(-1.0, 2.5, e).toFixed(2)}, ${beakTipX.toFixed(2)} ${beakTipY.toFixed(2)} Z`
    ].join(' ');

    const span = lerp(1.0, 1.38, e);
    const tipX = (-16.0 - e * 8.0) + w2 * 3.5 * span;
    const tipY = (-21.5 - e * 10.5) + w2 * 23.0 * span;
    const wristX = (2.0 + e * 5.2) + w1 * 1.4;
    const wristY = (-12.5 - e * 5.8) + w1 * 12.2 * span;
    const midTrailX = (-9.0 - e * 4.5) + w2 * 2.0;
    const midTrailY = (-8.0 - e * 3.0) + w2 * 13.0 * span;

    const dirY = 1 - w2 * 0.45;
    const f1x = tipX + lerp(1.0, -3.5, e), f1y = tipY + lerp(1.8, 4.2, e) * dirY;
    const g1x = tipX + lerp(1.4, 4.8, e),  g1y = tipY + lerp(2.6, 4.8, e) * dirY;
    const f2x = tipX + lerp(2.0, -2.0, e), f2y = tipY + lerp(3.6, 8.8, e) * dirY;
    const g2x = tipX + lerp(2.4, 6.2, e),  g2y = tipY + lerp(4.4, 8.6, e) * dirY;
    const f3x = tipX + lerp(3.0, 0.2, e),  f3y = tipY + lerp(5.4, 13.0, e) * dirY;
    const g3x = tipX + lerp(3.4, 7.6, e),  g3y = tipY + lerp(6.2, 12.2, e) * dirY;
    const f4x = tipX + lerp(4.0, 3.0, e),  f4y = tipY + lerp(7.2, 16.4, e) * dirY;

    const nearWing = [
      `M ${lerp(5.8, 8.2, e).toFixed(2)} -1.0`,
      `C ${lerp(4.6, 8.4, e).toFixed(2)} ${(wristY * 0.56).toFixed(2)}, ${wristX.toFixed(2)} ${wristY.toFixed(2)}, ${tipX.toFixed(2)} ${tipY.toFixed(2)}`,
      `L ${f1x.toFixed(2)} ${f1y.toFixed(2)}`,
      `L ${g1x.toFixed(2)} ${g1y.toFixed(2)}`,
      `L ${f2x.toFixed(2)} ${f2y.toFixed(2)}`,
      `L ${g2x.toFixed(2)} ${g2y.toFixed(2)}`,
      `L ${f3x.toFixed(2)} ${f3y.toFixed(2)}`,
      `L ${g3x.toFixed(2)} ${g3y.toFixed(2)}`,
      `L ${f4x.toFixed(2)} ${f4y.toFixed(2)}`,
      `C ${midTrailX.toFixed(2)} ${midTrailY.toFixed(2)}, -6.2 ${lerp(1.4, 3.8, e).toFixed(2)}, -5.2 ${lerp(1.2, 2.8, e).toFixed(2)}`,
      `C -1.0 ${lerp(2.0, 3.4, e).toFixed(2)}, 3.4 ${lerp(1.4, 2.2, e).toFixed(2)}, ${lerp(5.8, 8.2, e).toFixed(2)} -1.0 Z`
    ].join(' ');

    const fTipX = (-7.8 - e * 6.5) + w2 * 2.6 * span;
    const fTipY = (-26.0 - e * 10.0) + w2 * 20.5 * span;
    const fWristX = (6.4 + e * 4.2) + w1 * 1.1;
    const fWristY = (-14.2 - e * 5.2) + w1 * 11.0 * span;
    const fTrailX = (-2.0 - e * 3.5) + w2 * 1.6;
    const fTrailY = (-10.2 - e * 3.0) + w2 * 10.8 * span;

    const ff1x = fTipX + lerp(1.0, -2.8, e), ff1y = fTipY + lerp(1.8, 3.8, e) * dirY;
    const fg1x = fTipX + lerp(1.5, 4.4, e),  fg1y = fTipY + lerp(2.8, 4.2, e) * dirY;
    const ff2x = fTipX + lerp(2.1, -1.2, e), ff2y = fTipY + lerp(3.8, 7.8, e) * dirY;
    const fg2x = fTipX + lerp(2.6, 5.6, e),  fg2y = fTipY + lerp(4.8, 7.6, e) * dirY;
    const ff3x = fTipX + lerp(3.2, 1.0, e),  ff3y = fTipY + lerp(5.8, 11.2, e) * dirY;

    const farWing = [
      `M ${lerp(7.4, 9.8, e).toFixed(2)} -1.8`,
      `C ${lerp(7.8, 10.4, e).toFixed(2)} ${(fWristY * 0.54).toFixed(2)}, ${fWristX.toFixed(2)} ${fWristY.toFixed(2)}, ${fTipX.toFixed(2)} ${fTipY.toFixed(2)}`,
      `L ${ff1x.toFixed(2)} ${ff1y.toFixed(2)}`,
      `L ${fg1x.toFixed(2)} ${fg1y.toFixed(2)}`,
      `L ${ff2x.toFixed(2)} ${ff2y.toFixed(2)}`,
      `L ${fg2x.toFixed(2)} ${fg2y.toFixed(2)}`,
      `L ${ff3x.toFixed(2)} ${ff3y.toFixed(2)}`,
      `C ${fTrailX.toFixed(2)} ${fTrailY.toFixed(2)}, 0.4 -0.4, 0.4 -0.4`,
      `Z`
    ].join(' ');

    return { bodyPath, nearWing, farWing };
  }

  // Vertex-by-vertex morph from poised hovering dove -> 3/4 sideways open Bible (width = 92px = 1/3 wordmark)
  const MORPH_DOVE_PTS = [
    [-46.0, -17.5],
    [-34.0, -24.5], [-18.5, -20.5], [ -7.5,  -7.5],
    [ -5.0, -12.2], [ -1.2, -12.2], [ -0.4,  -6.8],
    [  3.5, -10.8], [ 11.0, -19.0], [ 20.5, -23.0],
    [ 31.5, -25.2], [ 42.5, -21.2], [ 47.0, -15.5],
    [ 33.0,  -7.2], [ 15.8,  -3.2], [  2.2,   6.8],
    [ -1.0,  13.2], [ -5.6,  13.2], [ -8.2,   7.0],
    [-20.2,  -2.8], [-34.5,  -7.6], [-46.0, -17.5]
  ];
  const MORPH_BIBLE_PTS = [
    [-43.5,   2.4],
    [-39.0,  -9.8], [-24.5, -14.2], [-11.5,  -5.8],
    [ -7.8,  -3.4], [ -5.2,  -0.6], [ -3.6,   3.2],
    [ -0.5,  -2.2], [  5.2,  -7.8], [ 14.8, -11.2],
    [ 26.8, -15.4], [ 38.8,  -9.6], [ 44.2,   4.2],
    [ 31.8,   1.2], [ 16.0,   3.6], [  0.6,   9.8],
    [ -1.8,  10.8], [ -4.4,  10.8], [ -6.8,   9.8],
    [-20.8,   3.6], [-34.0,   0.2], [-43.5,   2.4]
  ];

  const COVER_PATH = 'M -46 3.5 C -36 1.0, -21 4.8, -6.5 11.2 C -4.2 12.2, -1.8 12.2, 0.8 11.0 C 15.5 4.6, 32.5 2.0, 46.0 5.6 L 43.4 9.0 C 30.8 6.0, 15.2 8.2, 0.6 14.5 C -2.0 15.6, -4.6 15.6, -7.2 14.4 C -21.2 8.0, -35.2 4.6, -44.2 6.8 Z';
  const EDGE_SLIT_1 = 'M -41.0 0.3 C -31.8 -3.2, -18.5 -0.2, -6.2 6.8 C -4.0 8.0, -1.8 8.0, 0.4 6.8 C 14.8 0.2, 30.2 -2.6, 42.0 1.6';
  const EDGE_SLIT_2 = 'M -39.5 -2.4 C -30.5 -6.2, -17.8 -3.4, -5.4 4.2 C -3.8 5.2, -2.0 5.2, -0.2 4.1 C 13.8 -3.2, 29.2 -6.0, 40.4 -1.4';
  const GUTTER_LINE = 'M -3.4 3.6 C -4.6 -2.5, -6.5 -7.5, -8.8 -11.2';
  const RIBBON_PATH = 'M -3.5 11.4 C -4.2 15.8, -2.4 19.6, -5.4 23.8 L -7.6 22.0 L -9.6 24.0 C -7.0 19.4, -7.8 15.6, -6.4 11.2 Z';

  function buildBibleGeometry(morphM) {
    const m = easeInOutCubic(clamp(morphM, 0, 1));
    const pts = MORPH_DOVE_PTS.map((dp, idx) => {
      const bp = MORPH_BIBLE_PTS[idx];
      return [lerp(dp[0], bp[0], m), lerp(dp[1], bp[1], m)];
    });
    const pt = i => `${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
    const pagesMain = [
      `M ${pt(0)}`,
      `C ${pt(1)}, ${pt(2)}, ${pt(3)}`,
      `C ${pt(4)}, ${pt(5)}, ${pt(6)}`,
      `C ${pt(7)}, ${pt(8)}, ${pt(9)}`,
      `C ${pt(10)}, ${pt(11)}, ${pt(12)}`,
      `C ${pt(13)}, ${pt(14)}, ${pt(15)}`,
      `C ${pt(16)}, ${pt(17)}, ${pt(18)}`,
      `C ${pt(19)}, ${pt(20)}, ${pt(21)} Z`
    ].join(' ');
    return {
      pagesMain,
      coverReveal: smoothstep(0.50, 0.96, m),
      detailReveal: smoothstep(0.68, 0.98, m),
      transform: `translate(0, ${((1 - m) * 5.0).toFixed(2)})`
    };
  }

  const RAY_SPECS = [
    { ang: -174, spread: 1.8, len: 235, op: 0.42 },
    { ang: -166, spread: 1.2, len: 205, op: 0.30 },
    { ang: -158, spread: 2.5, len: 250, op: 0.56 },
    { ang: -149, spread: 1.3, len: 215, op: 0.34 },
    { ang: -141, spread: 2.8, len: 255, op: 0.60 },
    { ang: -132, spread: 1.4, len: 220, op: 0.36 },
    { ang: -124, spread: 2.4, len: 248, op: 0.54 },
    { ang: -116, spread: 1.2, len: 210, op: 0.32 },
    { ang: -108, spread: 2.8, len: 255, op: 0.62 },
    { ang: -99,  spread: 1.4, len: 222, op: 0.38 },
    { ang: -90,  spread: 3.1, len: 260, op: 0.68 },
    { ang: -81,  spread: 1.4, len: 222, op: 0.38 },
    { ang: -72,  spread: 2.8, len: 255, op: 0.62 },
    { ang: -64,  spread: 1.2, len: 210, op: 0.32 },
    { ang: -56,  spread: 2.4, len: 248, op: 0.54 },
    { ang: -48,  spread: 1.4, len: 220, op: 0.36 },
    { ang: -39,  spread: 2.8, len: 255, op: 0.60 },
    { ang: -31,  spread: 1.3, len: 215, op: 0.34 },
    { ang: -22,  spread: 2.5, len: 250, op: 0.56 },
    { ang: -14,  spread: 1.2, len: 205, op: 0.30 },
    { ang: -6,   spread: 1.8, len: 235, op: 0.42 }
  ];

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function mount(host, opts) {
    const dark = !opts || opts.dark !== false;
    const onDone = opts && typeof opts.onDone === 'function' ? opts.onDone : null;
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // Light skin: Mockup II (Calligraphic Ink) + Parchment + Solar Gold rays + 50% zoom
    // Dark skin:  Mockup III (Luminous Veil) + Obsidian + Dawn Amber rays + 50% zoom
    const pal = dark ? {
      mode: 'm3',
      bg: '#0d0f13', bgGlow: '#1a1e28', text: '#f1e8d2',
      gold: '#d8b26a', goldBright: '#f0d49a', cutout: '#0d0f13',
      shadow: 'rgba(0,0,0,0.42)',
      smLight: '#edf1f5', smMid: '#cdd6df',
      ray0: '#fff1d9', rayO0: '0.70', ray1: '#ffb352', rayO1: '0.40', ray2: '#e87635'
    } : {
      mode: 'm2',
      bg: '#faf7f0', bgGlow: '#efe7d6', text: '#1f1b16',
      ink: '#24201a', gold: '#8a5a12', cutout: '#faf7f0',
      shadow: 'rgba(31,27,22,0.14)',
      smLight: '#6a655e', smMid: '#857f75',
      ray0: '#e8a825', rayO0: '0.55', ray1: '#d48617', rayO1: '0.28', ray2: '#b8680c'
    };

    host.classList.add('skp-anim');
    host.classList.toggle('skp-light', !dark);

    const wrap = host.querySelector('.skp-in') || host;
    wrap.innerHTML = '';

    const svg = el('svg', {
      class: 'skp-svg',
      viewBox: '160 0 480 500',
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'Timotheos'
    }, wrap);

    const defs = el('defs', {}, svg);

    const bgGrad = el('radialGradient', { id: 'twsp_bg', cx: '50%', cy: '48%', r: '62%' }, defs);
    el('stop', { offset: '0%', 'stop-color': pal.bgGlow }, bgGrad);
    el('stop', { offset: '100%', 'stop-color': pal.bg }, bgGrad);

    const auraGrad = el('radialGradient', { id: 'twsp_aura', cx: '50%', cy: '50%', r: '50%' }, defs);
    el('stop', { offset: '0%', 'stop-color': pal.gold, 'stop-opacity': '0.26' }, auraGrad);
    el('stop', { offset: '55%', 'stop-color': pal.gold, 'stop-opacity': '0.07' }, auraGrad);
    el('stop', { offset: '100%', 'stop-color': pal.gold, 'stop-opacity': '0' }, auraGrad);

    const silGrad = el('linearGradient', { id: 'twsp_sil', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#faf4e6' }, silGrad);
    el('stop', { offset: '55%', 'stop-color': '#e6cfa1' }, silGrad);
    el('stop', { offset: '100%', 'stop-color': '#d8b26a' }, silGrad);

    const glowFilter = el('filter', { id: 'twsp_glow', x: '-40%', y: '-40%', width: '180%', height: '180%' }, defs);
    el('feGaussianBlur', { stdDeviation: '3.2', result: 'blur' }, glowFilter);
    const feMerge = el('feMerge', {}, glowFilter);
    el('feMergeNode', { in: 'blur' }, feMerge);
    el('feMergeNode', { in: 'SourceGraphic' }, feMerge);

    const sheenGrad = el('linearGradient', { id: 'twsp_sheen', x1: '0%', y1: '0%', x2: '100%', y2: '0%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0' }, sheenGrad);
    el('stop', { offset: '50%', 'stop-color': '#fff6df', 'stop-opacity': '0.85' }, sheenGrad);
    el('stop', { offset: '100%', 'stop-color': '#ffffff', 'stop-opacity': '0' }, sheenGrad);

    const smokeCoreFilter = el('filter', { id: 'twsp_smCore', x: '-60%', y: '-80%', width: '220%', height: '260%' }, defs);
    el('feGaussianBlur', { stdDeviation: '1.5' }, smokeCoreFilter);
    const smokeVeilFilter = el('filter', { id: 'twsp_smVeil', x: '-60%', y: '-80%', width: '220%', height: '260%' }, defs);
    el('feGaussianBlur', { stdDeviation: '3.8' }, smokeVeilFilter);

    const smokeGrad = el('linearGradient', { id: 'twsp_smGrad', x1: '0%', y1: '100%', x2: '0%', y2: '0%' }, defs);
    el('stop', { offset: '0%', 'stop-color': pal.smLight, 'stop-opacity': '0.0' }, smokeGrad);
    el('stop', { offset: '24%', 'stop-color': pal.smLight, 'stop-opacity': '0.92' }, smokeGrad);
    el('stop', { offset: '68%', 'stop-color': pal.smMid, 'stop-opacity': '0.58' }, smokeGrad);
    el('stop', { offset: '100%', 'stop-color': pal.smMid, 'stop-opacity': '0.0' }, smokeGrad);

    const rayGrad = el('radialGradient', { id: 'twsp_rayGrad', cx: '0', cy: '0', r: '255', gradientUnits: 'userSpaceOnUse' }, defs);
    el('stop', { offset: '0%', 'stop-color': pal.ray0, 'stop-opacity': pal.rayO0 }, rayGrad);
    el('stop', { offset: '38%', 'stop-color': pal.ray1, 'stop-opacity': pal.rayO1 }, rayGrad);
    el('stop', { offset: '100%', 'stop-color': pal.ray2, 'stop-opacity': '0.0' }, rayGrad);

    const rayFilter = el('filter', { id: 'twsp_rayBlur', x: '-40%', y: '-60%', width: '180%', height: '160%' }, defs);
    el('feGaussianBlur', { stdDeviation: '1.9' }, rayFilter);

    const rayClip = el('clipPath', { id: 'twsp_rayClip' }, defs);
    el('rect', { x: '-320', y: '-320', width: '640', height: '320' }, rayClip);

    // Full-bleed background
    el('rect', { x: 0, y: 0, width: 800, height: 500, fill: 'url(#twsp_bg)' }, svg);

    // 50% zoom composition centered at (400, 250)
    const zoomGroup = el('g', { transform: 'translate(400, 250) scale(0.5) translate(-400, -250)' }, svg);

    const auraCircle = el('circle', { cx: 525, cy: 86, r: 150, fill: 'url(#twsp_aura)', opacity: 0 }, zoomGroup);

    // Upper-half rising-sun rays zoomed out 50% behind center of "Timotheos"
    const sunrayGroup = el('g', { transform: 'translate(400, 244) scale(0.5)', 'clip-path': 'url(#twsp_rayClip)', opacity: 0 }, zoomGroup);
    const sunrayBlurred = el('g', { filter: 'url(#twsp_rayBlur)' }, sunrayGroup);
    const sunraySpin = el('g', {}, sunrayBlurred);
    const sunrayCore = el('ellipse', { cx: 0, cy: 0, rx: 112, ry: 48, fill: 'url(#twsp_rayGrad)', opacity: 0.78 }, sunrayBlurred);
    RAY_SPECS.forEach(r => {
      const a1 = (r.ang - r.spread * 0.5) * Math.PI / 180;
      const a2 = (r.ang + r.spread * 0.5) * Math.PI / 180;
      const x1 = Math.cos(a1) * r.len, y1 = Math.sin(a1) * r.len;
      const x2 = Math.cos(a2) * r.len, y2 = Math.sin(a2) * r.len;
      el('path', {
        d: `M 0 0 L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Z`,
        fill: 'url(#twsp_rayGrad)',
        opacity: r.op.toFixed(2)
      }, sunraySpin);
    });

    // Timotheos wordmark
    const wordmark = el('text', {
      x: 400, y: 244,
      'text-anchor': 'middle',
      'font-family': "Literata, 'Source Serif 4', Georgia, serif",
      'font-weight': '500',
      'font-size': '56',
      'letter-spacing': '-0.01em',
      fill: pal.text
    }, zoomGroup);
    wordmark.textContent = 'Timotheos';

    // Open Bible silhouette centered beneath wordmark (width 92px = 1/3 of wordmark)
    const bibleOuter = el('g', { transform: 'translate(400, 286)', opacity: 0 }, zoomGroup);
    const bibleInner = el('g', {}, bibleOuter);
    const bibleShadow = el('ellipse', { cx: 0, cy: 17.5, rx: 40, ry: 4.5, fill: pal.shadow, opacity: 0 }, bibleInner);
    const bibleCover = el('path', { d: COVER_PATH, fill: dark ? pal.gold : pal.ink, opacity: 0 }, bibleInner);
    const biblePages = el('path', { fill: dark ? 'url(#twsp_sil)' : pal.ink }, bibleInner);
    const bibleSlit1 = el('path', { d: EDGE_SLIT_1, fill: 'none', stroke: pal.cutout, 'stroke-width': '1.65', 'stroke-linecap': 'round', opacity: 0 }, bibleInner);
    const bibleSlit2 = el('path', { d: EDGE_SLIT_2, fill: 'none', stroke: pal.cutout, 'stroke-width': '1.05', 'stroke-linecap': 'round', opacity: 0 }, bibleInner);
    const bibleGutter = el('path', { d: GUTTER_LINE, fill: 'none', stroke: pal.cutout, 'stroke-width': '1.2', 'stroke-linecap': 'round', opacity: 0 }, bibleInner);
    const bibleRibbon = el('path', { d: RIBBON_PATH, fill: pal.gold, opacity: 0 }, bibleInner);
    const bibleSheen = el('path', { d: EDGE_SLIT_1, fill: 'none', stroke: 'url(#twsp_sheen)', 'stroke-width': '1.8', 'stroke-linecap': 'round', opacity: 0 }, bibleInner);

    // Silky curling cigar-smoke ribbons in front of the open Bible
    const smokeGroup = el('g', { transform: 'translate(400, 286)', opacity: 0 }, zoomGroup);
    const smokeVeils = [0, 1, 2].map(() => el('path', {
      fill: 'none', stroke: 'url(#twsp_smGrad)', 'stroke-linecap': 'round',
      filter: 'url(#twsp_smVeil)', opacity: 0
    }, smokeGroup));
    const smokeCores = [0, 1, 2, 3].map(() => el('path', {
      fill: 'none', stroke: 'url(#twsp_smGrad)', 'stroke-linecap': 'round',
      filter: 'url(#twsp_smCore)', opacity: 0
    }, smokeGroup));

    // Eagle -> Dove group
    const birdGroup = el('g', dark ? { filter: 'url(#twsp_glow)', opacity: 0 } : { opacity: 0 }, zoomGroup);
    const birdFarWing = el('path', { fill: dark ? pal.goldBright : pal.ink, opacity: dark ? '0.68' : '0.62' }, birdGroup);
    const birdBody = el('path', { fill: dark ? 'url(#twsp_sil)' : pal.ink }, birdGroup);
    const birdNearWing = el('path', { fill: dark ? 'url(#twsp_sil)' : pal.ink }, birdGroup);

    function render(p) {
      const flightP = clamp((p - 0.02) / 0.46, 0, 1);
      const arcFrac = 0.68 * flightP + 0.32 * (1 - Math.pow(1 - flightP, 2.2));
      const pos = evalBezier(tAtArcFraction(arcFrac));

      const hoverP = clamp((p - 0.48) / 0.19, 0, 1);
      const hoverWeight = smoothstep(0.45, 0.50, p) * (1 - smoothstep(0.65, 0.69, p));
      const morphM = clamp((p - 0.67) / 0.13, 0, 1);
      const doveBlend = smoothstep(0.46, 0.60, arcFrac);

      const flightFlaps = lerp(flightP * Math.PI * 7.0, flightP * Math.PI * 9.0, doveBlend);
      const hoverFlaps = hoverP * Math.PI * 6.0;
      const flapPhase = flightFlaps + hoverFlaps;

      const hoverBobY = hoverWeight * (-Math.sin(hoverFlaps - 0.65) * 4.8 - 1.5);
      const hoverDriftX = hoverWeight * Math.sin(hoverFlaps * 0.5) * 1.4;
      const birdX = pos.x + hoverDriftX;
      const birdY = pos.y + hoverBobY;

      const birdIn = smoothstep(0.02, 0.07, p);
      const birdOut = 1 - smoothstep(0.65, 0.70, p);
      const birdOp = birdIn * birdOut;
      const morphPrep = smoothstep(0.63, 0.69, p);

      birdGroup.setAttribute('opacity', birdOp.toFixed(3));
      if (birdOp > 0.002) {
        const bp = buildBirdPaths(flapPhase, morphPrep, doveBlend);
        const roll = smoothstep(0.36, 0.66, arcFrac);
        const rawScaleY = -Math.cos(roll * Math.PI);
        const bankScaleY = Math.abs(rawScaleY) < 0.26 ? (rawScaleY < 0 ? -0.26 : 0.26) : rawScaleY;
        let rawAngle = pos.angle;
        if (rawAngle < -90) rawAngle += 360;
        const levelBlend = smoothstep(0.41, 0.49, p);
        const finalAngle = lerp(rawAngle, 0, levelBlend) + hoverWeight * -11.0;
        const birdScale = lerp(1.22, 0.82, doveBlend) * lerp(1, 1.08, morphPrep);
        birdGroup.setAttribute(
          'transform',
          `translate(${birdX.toFixed(2)}, ${birdY.toFixed(2)}) rotate(${finalAngle.toFixed(2)}) scale(${birdScale.toFixed(3)}, ${(birdScale * bankScaleY).toFixed(3)})`
        );
        birdBody.setAttribute('d', bp.bodyPath);
        birdNearWing.setAttribute('d', bp.nearWing);
        birdFarWing.setAttribute('d', bp.farWing);
      }

      if (dark) {
        const auraX = lerp(birdX, 400, smoothstep(0.48, 0.80, p));
        const auraY = lerp(birdY, 268, smoothstep(0.48, 0.80, p));
        const auraR = lerp(115, 175, smoothstep(0.03, 0.88, p));
        const auraOp = smoothstep(0.02, 0.12, p) * lerp(0.84, 0.50, smoothstep(0.76, 1.0, p));
        auraCircle.setAttribute('cx', auraX.toFixed(1));
        auraCircle.setAttribute('cy', auraY.toFixed(1));
        auraCircle.setAttribute('r', auraR.toFixed(1));
        auraCircle.setAttribute('opacity', auraOp.toFixed(3));
      }

      const morphOp = smoothstep(0.65, 0.70, p);
      bibleOuter.setAttribute('opacity', morphOp.toFixed(3));
      if (morphOp > 0.002) {
        const geo = buildBibleGeometry(morphM);
        bibleInner.setAttribute('transform', geo.transform);
        biblePages.setAttribute('d', geo.pagesMain);
        bibleCover.setAttribute('opacity', (geo.coverReveal * (dark ? 0.84 : 0.82)).toFixed(3));
        bibleCover.setAttribute('transform', `scale(${lerp(0.25, 1.0, geo.coverReveal).toFixed(3)}, 1)`);
        bibleSlit1.setAttribute('opacity', geo.detailReveal.toFixed(3));
        bibleSlit2.setAttribute('opacity', (geo.detailReveal * (dark ? 0.45 : 0.92)).toFixed(3));
        bibleGutter.setAttribute('opacity', geo.detailReveal.toFixed(3));
        bibleShadow.setAttribute('opacity', (geo.coverReveal * 0.7).toFixed(3));

        if (!dark) {
          const ribOp = smoothstep(0.78, 0.90, p);
          bibleRibbon.setAttribute('opacity', ribOp.toFixed(3));
          bibleRibbon.setAttribute('transform', `translate(0, ${((1 - ribOp) * -4).toFixed(2)})`);
        } else {
          const sheenT = smoothstep(0.78, 0.94, p);
          const sLen = 96;
          bibleSheen.setAttribute('stroke-dasharray', `24 ${sLen}`);
          bibleSheen.setAttribute('stroke-dashoffset', lerp(sLen, -sLen, sheenT).toFixed(1));
          bibleSheen.setAttribute('opacity', (Math.sin(sheenT * Math.PI) * 0.85).toFixed(3));
        }
      }

      // Synchronized curling cigar smoke + upper-half dawn sunrays (p 0.77..0.99)
      const smokeP = clamp((p - 0.77) / 0.22, 0, 1);
      if (smokeP > 0 && smokeP < 1) {
        smokeGroup.setAttribute('opacity', '1');
        const rise = easeOutCubic(smokeP);
        const alpha = smoothstep(0.0, 0.18, smokeP) * (1 - smoothstep(0.55, 1.0, smokeP));
        const makeWisp = (bx, by, hgt, sway, dx, ph, t) => {
          const h = hgt * rise;
          const y0 = by - t * 6;
          const y1 = y0 - h * 0.34, y2 = y0 - h * 0.68, y3 = y0 - h;
          const w1 = Math.sin(t * 5.2 + ph) * sway;
          const w2 = Math.sin(t * 5.2 + ph + 2.1) * sway * 1.25;
          const w3 = Math.sin(t * 5.2 + ph + 4.0) * sway * 1.1 + dx * rise;
          return `M ${bx.toFixed(1)} ${y0.toFixed(1)} C ${(bx + w1).toFixed(1)} ${y1.toFixed(1)}, ${(bx + w2).toFixed(1)} ${y2.toFixed(1)}, ${(bx + w3).toFixed(1)} ${y3.toFixed(1)}`;
        };
        const d0 = makeWisp(-3, 2, 66, 12.0, 8, 0.4, smokeP);
        const d1 = makeWisp(-20, 0, 52, 9.5, -14, 2.0, smokeP);
        const d2 = makeWisp(17, 1, 54, 9.5, 16, 3.8, smokeP);
        const d3 = makeWisp(3, 0, 74, 8.5, -6, 5.1, smokeP);
        const veils = [
          { d: d0, w: lerp(6.5, 14.5, smokeP), op: alpha * 0.38 },
          { d: d1, w: lerp(5.0, 11.5, smokeP), op: alpha * 0.30 },
          { d: d2, w: lerp(5.0, 11.5, smokeP), op: alpha * 0.30 }
        ];
        veils.forEach((v, i) => {
          smokeVeils[i].setAttribute('d', v.d);
          smokeVeils[i].setAttribute('stroke-width', v.w.toFixed(2));
          smokeVeils[i].setAttribute('opacity', v.op.toFixed(3));
        });
        const cores = [
          { d: d0, w: lerp(2.6, 5.2, smokeP), op: alpha * 0.76 },
          { d: d1, w: lerp(1.9, 3.8, smokeP), op: alpha * 0.60 },
          { d: d2, w: lerp(1.9, 3.8, smokeP), op: alpha * 0.60 },
          { d: d3, w: lerp(1.3, 2.6, smokeP), op: alpha * 0.50 }
        ];
        cores.forEach((c, i) => {
          smokeCores[i].setAttribute('d', c.d);
          smokeCores[i].setAttribute('stroke-width', c.w.toFixed(2));
          smokeCores[i].setAttribute('opacity', c.op.toFixed(3));
        });
      } else {
        smokeGroup.setAttribute('opacity', '0');
      }

      const rayP = clamp((p - 0.77) / 0.22, 0, 1);
      if (rayP > 0) {
        const re = easeOutCubic(rayP);
        sunrayGroup.setAttribute('opacity', (re * 0.96).toFixed(3));
        sunraySpin.setAttribute('transform', `scale(${lerp(0.65, 1.0, re).toFixed(3)})`);
        sunrayCore.setAttribute('opacity', (0.78 * re).toFixed(3));
      } else {
        sunrayGroup.setAttribute('opacity', '0');
      }
    }

    let rafId = 0, stopped = false, startTs = null;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      render(1);
      if (onDone) onDone();
    };

    if (reduced) {
      render(1);
      if (onDone) setTimeout(onDone, 180);
      return { skip: stop, stop };
    }

    render(0);
    const step = ts => {
      if (stopped) return;
      if (startTs === null) startTs = ts;
      const p = clamp((ts - startTs) / (DURATION * 1000), 0, 1);
      render(p);
      if (p >= 1) {
        stopped = true;
        if (onDone) onDone();
        return;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return { skip: stop, stop };
  }

  window.TimotheosSplash = { mount, DURATION };
})();
