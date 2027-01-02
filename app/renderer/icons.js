/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* Line icons drawn for Timotheos (24×24, stroke = currentColor). Original artwork, no third-party icon set. */
const ICONS = {
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  hand: '<path d="M8 13V6.5a1.5 1.5 0 013 0V11M11 11V4.5a1.5 1.5 0 013 0V11M14 11V5.5a1.5 1.5 0 013 0V13M17 9.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1.5a6 6 0 01-4.7-2.3L4.4 14.6a1.6 1.6 0 012.4-2L8 14"/>',
  forward: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  prev: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  prevBook: '<path d="M6 6v12M18 18l-8-6 8-6z"/>',
  nextBook: '<path d="M18 6v12M6 6l8 6-8 6z"/>',
  prevChap: '<path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/>',
  nextChap: '<path d="M13 17l5-5-5-5M6 17l5-5-5-5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pin: '<path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
  outline: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3.5 2"/>',
  bible: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M12 6.5v6M9.5 9h5"/>',
  book: '<path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5V19c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z"/><path d="M12 6v13.5"/>',
  textDown: '<path d="M2.5 19L8 5l5.5 14M4.6 14h6.8M16 12h6"/>',
  textUp: '<path d="M2.5 19L8 5l5.5 14M4.6 14h6.8M16 12h6M19 9v6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  compress: '<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M12 3v18M9 9l3 3 3-3M9 15l3-3 3 3"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M5.5 8h1.5M5.5 11h1.5M5.5 14h1.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  tree: '<path d="M4 5h6M4 12h6M4 19h6M14 5h6M14 12h6M14 19h6"/>',
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.6l3.8-1 3.7 15.5-3.8 1z"/>',
  lookup: '<path d="M4 19l5-14 5 14M6 14h6M16 19v-5a3 3 0 0 1 6 0v5M16 16.5h6"/>',
  commentary: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  study: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  panels: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M9 14h12"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.8-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><path d="M6 14h12v7H6z"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  float: '<rect x="8" y="3" width="13" height="11" rx="1.5"/><path d="M5 8H4.5A1.5 1.5 0 0 0 3 9.5v10A1.5 1.5 0 0 0 4.5 21h10a1.5 1.5 0 0 0 1.5-1.5V19"/>',
  dockIn: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18M10 9l3 3-3 3"/>',
  max: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  restore: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  subTopic: '<path d="M5 4v10h6"/><path d="M8.5 11.5L11 14l-2.5 2.5"/><path d="M16.5 10v8M12.5 14h8"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
  type: '<path d="M4 7V5h16v2M9 20h6M12 5v15"/>',
  lineSpacing: '<path d="M10 6h11M10 12h11M10 18h11"/><path d="M4 8l2-3 2 3M4 16l2 3 2-3M6 5v14"/>',
  hash: '<path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  puzzle: '<path d="M10 3h4v3a1.5 1.5 0 0 0 3 0V5h3v5h-1a1.5 1.5 0 0 0 0 3h1v6h-6v-1a1.5 1.5 0 0 0-3 0v1H4v-6h1a1.5 1.5 0 0 0 0-3H4V5h6z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  dots: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M8 20v-6h8v6"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  fontColor: '<path d="M6 16 12 4l6 12M8.2 12h7.6"/>',
  verseBg: '<rect x="3" y="7" width="18" height="6" rx="1.5"/><path d="M5 17h14M5 20h9"/>',
  highlighter: '<path d="m9 11 6-6 4 4-6 6zM9 11l-4 4v3h4l4-4M13 19h8"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>',
  speaker: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  detach: '<rect x="2.5" y="4" width="6.5" height="16" rx="1.2"/><rect x="15" y="4" width="6.5" height="16" rx="1.2"/><path d="M12 4v3M12 10.5v3M12 17v3"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  parallel: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="9.5" y="4" width="5" height="16" rx="1"/><rect x="16" y="4" width="5" height="16" rx="1"/>',
  layout: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  /* My Study buttons (two-tone: the shapes marked class="d" are filled softly with the line colour) */
  listNew: '<rect class="d" x="3" y="3.5" width="13" height="17" rx="2"/><rect x="3" y="3.5" width="13" height="17" rx="2"/><path d="M6.5 8.5h6M6.5 12h6M6.5 15.5h3.5M19.5 5.5v6M16.5 8.5h6"/>',
  rename: '<path class="d" d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.4 6.4a1.5 1.5 0 0 1-2.1 0z"/><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.4 6.4a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.4"/>',
  trash: '<path class="d" d="M6.5 7h11l-.9 12.2a1.6 1.6 0 0 1-1.6 1.5H9a1.6 1.6 0 0 1-1.6-1.5z"/><path d="M4.5 7h15M6.5 7l.9 12.2a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7M9.5 7V4.8a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7M10 11v5.5M14 11v5.5"/>',
  addVerse: '<path class="d" d="M5 4.5A1.5 1.5 0 0 1 6.5 3H14a1.5 1.5 0 0 1 1.5 1.5V21l-5.25-3.5L5 21z"/><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H14a1.5 1.5 0 0 1 1.5 1.5V21l-5.25-3.5L5 21zM19.5 4.5v6M16.5 7.5h6"/>',
  sort: '<path d="M4 6h9M4 12h6M4 18h3"/><path d="M17 5v14M13.5 15.5 17 19l3.5-3.5"/>',
  copyRefs: '<rect class="d" x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/><rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M12.2 13h6.6M12.2 16.2h6.6M14.4 11l-.8 7.6M17.4 11l-.8 7.6"/>',
  copyText: '<rect class="d" x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/><rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M12 12.5h6M12 15h6M12 17.5h3.5"/>',
  exportList: '<path class="d" d="M4 14.5v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4z"/><path d="M4 14.5v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M12 15V4M7.5 8.5 12 4l4.5 4.5"/>',
  exportDict: '<path class="d" d="M3 8c2.5-1.2 5-1.2 7.5.3V20c-2.5-1.5-5-1.5-7.5-.3z"/><path d="M3 8c2.5-1.2 5-1.2 7.5.3V20c-2.5-1.5-5-1.5-7.5-.3zM10.5 8.3V20M17 15V4.5M13.5 8 17 4.5 20.5 8"/>',
  exportNote: '<path class="d" d="M3.5 6A1.5 1.5 0 0 1 5 4.5h6A1.5 1.5 0 0 1 12.5 6v7.5A1.5 1.5 0 0 1 11 15H8l-4.5 4z"/><path d="M3.5 6A1.5 1.5 0 0 1 5 4.5h6A1.5 1.5 0 0 1 12.5 6v7.5A1.5 1.5 0 0 1 11 15H8l-4.5 4zM17 15V4.5M13.5 8 17 4.5 20.5 8"/>',
  calendar: '<rect class="d" x="3.5" y="5" width="17" height="15.5" rx="2.2"/><rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M12 14h2M8 17h2"/>',
  calendarPlus: '<rect class="d" x="3.5" y="5" width="17" height="15.5" rx="2.2"/><rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5.5M9.2 15.75h5.6"/>',
  fastFwd: '<path class="d" d="M4 6.5 12 12l-8 5.5z"/><path d="M4 6.5 12 12l-8 5.5zM12.5 6.5 20.5 12l-8 5.5z"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/>',
  setHere: '<path class="d" d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><path d="M12 8.5v5M9.5 11h5"/>',
};
const DEFAULT_ICONS = Object.freeze(Object.assign({}, ICONS));
let activeBuiltinPack = 'default';
let activeAddonPack = null;

function listBuiltinPacks() {
  const list = Array.isArray(window.TIMOTHEOS_BUILTIN_ICON_PACKS) ? window.TIMOTHEOS_BUILTIN_ICON_PACKS : [];
  return [{ id: 'default', name: 'Timotheos Default', desc: 'Original clean line icons', license: 'AGPL-3.0-or-later', icons: DEFAULT_ICONS }, ...list];
}
function findBuiltinPack(id) {
  if (!id || id === 'default') return null;
  const list = Array.isArray(window.TIMOTHEOS_BUILTIN_ICON_PACKS) ? window.TIMOTHEOS_BUILTIN_ICON_PACKS : [];
  return list.find(p => p && p.id === id) || null;
}
function applyLayers() {
  Object.assign(ICONS, DEFAULT_ICONS);
  const bp = findBuiltinPack(activeBuiltinPack);
  if (bp && bp.icons) {
    for (const [k, svg] of Object.entries(bp.icons)) {
      if (typeof svg === 'string' && !/<script|on\w+\s*=/i.test(svg)) ICONS[k] = svg;
    }
  }
  if (activeAddonPack) {
    for (const [k, svg] of Object.entries(activeAddonPack)) {
      if (typeof svg === 'string' && !/<script|on\w+\s*=/i.test(svg)) ICONS[k] = svg;
    }
  }
  if (typeof document !== 'undefined') refreshIcons(document);
}
function setBuiltinPack(id) {
  activeBuiltinPack = (typeof id === 'string' && id) ? id : 'default';
  applyLayers();
}
function setAddonPack(map) {
  activeAddonPack = (map && typeof map === 'object' && Object.keys(map).length) ? Object.assign({}, map) : null;
  applyLayers();
}
let _svgUid = 0;
function scopeSvgIds(svg) {
  if (!svg || svg.indexOf('url(#') === -1) return svg;
  const p = 'tmi' + (++_svgUid) + '_';
  return svg
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${p}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${p}${id})`);
}
function previewIcon(packId, name, size = 19) {
  const bp = findBuiltinPack(packId);
  const body = scopeSvgIds((bp && bp.icons && bp.icons[name]) || DEFAULT_ICONS[name] || '');
  return `<svg class="ic-prev" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
/** an inline SVG for an icon name */
function icon(name, size = 18, cls = '') {
  return `<svg class="ic${cls ? ' ' + cls : ''}" data-ic="${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${scopeSvgIds(ICONS[name] || '')}</svg>`;
}
/** fill every element that has data-icon="name" with its icon */
function fillIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.querySelector(':scope > svg.ic')) continue;
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, +(el.dataset.iconSize || 18)));
  }
}
/** live-refresh every rendered SVG icon in the DOM after an icon pack is installed or toggled */
function refreshIcons(root = document) {
  for (const svg of root.querySelectorAll('svg.ic[data-ic]')) {
    const n = svg.dataset.ic;
    if (n && ICONS[n] != null) svg.innerHTML = scopeSvgIds(ICONS[n]);
  }
}
window.TimotheosIcons = { icon, fillIcons, refreshIcons, setBuiltinPack, setAddonPack, listBuiltinPacks, previewIcon, ICONS };
