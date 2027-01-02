/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

let ok = 0;
function check(cond, msg) {
  assert(cond, msg);
  ok++;
  console.log('ok - ' + msg);
}

const ROOT = path.resolve(__dirname, '../..');
const appSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/app.js'), 'utf8');
const dockSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/dock.js'), 'utf8');
const modSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/modules.js'), 'utf8');
const bvSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/bookview.js'), 'utf8');
const optSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/options.js'), 'utf8');
const studySrc = fs.readFileSync(path.join(ROOT, 'app/renderer/study.js'), 'utf8');
const skinUiSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/panelskin-ui.js'), 'utf8');
const popwinSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/popwin.js'), 'utf8');
const puiSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/pui.js'), 'utf8');
const speechSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/speech-ui.js'), 'utf8');
const toolsSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/tools-ui.js'), 'utf8');
const grabSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/grabscroll.js'), 'utf8');
const viewMenuSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/viewmenu-ui.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'app/renderer/index.html'), 'utf8');

// 1. Rename Books & chapters -> Bible Tree across panel registries
check(/\['tree',\s*'Bible Tree'/.test(appSrc), 'app.js registers tree panel as Bible Tree');
check(/tree:\s*'Bible Tree'/.test(skinUiSrc) && /tree:\s*'Bible Tree'/.test(popwinSrc) && /tree:\s*'Bible Tree'/.test(puiSrc),
  'panelskin-ui.js, popwin.js, and pui.js use Bible Tree label');

// 2. Book view top header: show topic-head h4 without duplicate in-body module header, set panel caption title
check(/t\.includeTopic !== false && !dupHead/.test(modSrc) && /#libBody'\)\.innerHTML\s*=\s*`<div class="entry" data-subject="\$\{esc\(t\.subject\)\}">\$\{showHead \? `<h4 class="topic-head">\$\{esc\(t\.subject\)\}<\/h4>` : ''\}\$\{rawBodyHtml\}<\/div>`/.test(modSrc),
  'modules.js renders #libBody with topic-head h4 when includeTopic is allowed and not duplicated');
check(/TimotheosDock\.retitle\('lib',\s*\(info\.title\s*\|\|\s*info\.abbr\)\s*\?\s*`Library · \$\{info\.title \|\| info\.abbr\}`\s*:\s*'Library'\)/.test(modSrc),
  'modules.js puts open module title into Library panel top header');

// 3. Multi-instance Book Module panel (bm0, bm1, ...): no category bar, top module header, unlimited instances
check(/const isBookMod = id => \/\^bm\\d\+\$\/\.test\(id\)/.test(dockSrc) && /id:\s*'newbm',\s*title:\s*'Book Module'/.test(dockSrc),
  'dock.js supports unlimited bm<n> Book Module panels in Add Panel menu');
check(/isNewBookMod:\s*true/.test(optSrc) && /TimotheosNewBookModIn/.test(optSrc),
  'options.js includes draggable Book Module entry in Layout & Panels');
check(/class="bmbible"/.test(dockSrc) && !/bmmodbtn/.test(bvSrc) && !/libgroups/.test(bvSrc),
  'Book Module panel displays module title in top bar and removes redundant dropdown and categories');
check(['bmspeak', 'bmcopy', 'bmprint', 'bmexport', 'bminfo', 'bmcompress', 'bmgrab'].every(c => bvSrc.includes(c)),
  'Book Module panel includes Library-style tool icons (speak, copy, print, export, properties, compress, drag-to-scroll)');
check(['bmzin', 'bmzout', 'bmfcolor', 'bmfont', 'bmbg', 'bmalign', 'bmpen', 'bmul'].every(c => bvSrc.includes(c)),
  'Book Module panel includes applicable Bible-view formatting tools (zoom, colour, font, background, align/spacing, highlighter, underline)');
check(/bodyEl\s*\|\|\s*document\.querySelector\('#libBody'\)/.test(speechSrc)
  && /useSrc\s*=\s*src\s*&&\s*src\.id/.test(toolsSrc)
  && /\['bm',\s*'\.bmbody'\]/.test(grabSrc)
  && /\.bmbody\s+\.ebody\[data-amod\]/.test(viewMenuSrc),
  'speech-ui, tools-ui, grabscroll, and viewmenu-ui support Book Module panels');
check(/t\.includeTopic !== false && !dupHead/.test(bvSrc) && /<div class="entry" data-subject="\$\{esc\(t\.subject \|\| ''\)\}">\$\{showHead \? `<h4 class="topic-head">\$\{esc\(t\.subject\)\}<\/h4>` : ''\}\$\{styled\}<\/div>/.test(bvSrc),
  'Book Module panel shows topic-head h4 when includeTopic is allowed and not duplicated');

// 4. Custom layout auto-save on switch (on by default, custom layouts only, never overwrites presets)
check(/id="optAutoSaveLayouts"\s+checked/.test(html) && /saveActiveCustomLayout/.test(optSrc),
  'auto-save custom layouts toggle exists (on by default) and options.js implements saveActiveCustomLayout');
const presetCheck = /saveActiveCustomLayout\(nextKey\)\s*\{[\s\S]*?if\s*\(!cur\.startsWith\('saved:'\)/.test(optSrc);
check(presetCheck, 'saveActiveCustomLayout only auto-saves saved: custom layouts and never touches presets');

// 5. Ctrl+Left Click Bible word lookup + context menu shortcut hint
check(/<kbd>Ctrl\+Click<\/kbd>/.test(studySrc), 'study.js shows Ctrl+Click shortcut next to Look up in Library');
check(/ctrlWordLookup[\s\S]*?TimotheosModules\.wordAt\(e\)[\s\S]*?TimotheosModules\.lookupWord\(w\)/.test(appSrc),
  'app.js triggers Library lookup on Ctrl+Left Click on a Bible view word');

// 6. Custom layout drag-reorder, rename, Layout & Panels − / ✎ buttons, and sticky inline parallel header
const parSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/parallel.js'), 'utf8');
const wbCss = fs.readFileSync(path.join(ROOT, 'app/renderer/workbench.css'), 'utf8');
check(/function reorderSavedLayouts\(/.test(optSrc) && /draggable="true"/.test(optSrc) && /addEventListener\('drop'/.test(optSrc),
  'options.js supports dragging custom layout tabs in the layout strip to reorder them');
check(/function renameSavedLayout\(/.test(optSrc) && /data-saved-ren=/.test(optSrc) && /data-saved-del=/.test(optSrc) && /addEventListener\('contextmenu'/.test(optSrc),
  'options.js adds rename & remove buttons in Layout & Panels and right-click rename/remove on layout strip tabs');
check(/\.bv-parallel\s+\.bvparbar\s*\{[^}]*position:\s*sticky;\s*top:\s*0/.test(wbCss)
  && /\.bv-parallel\s+\.ptable\s+\.phd\s*>\s*\*\s*\{[^}]*top:\s*var\(--bvparbar-h/.test(wbCss)
  && /--bvparbar-h/.test(parSrc),
  'inline Parallel Bible header (.bvparbar) stays sticky above sticky column headers when scrolling');

// 7. Book Module side panel parity, right-click topic rename/location menu, and line spacing fix
const usermodSrc = fs.readFileSync(path.join(ROOT, 'app/lib/usermod.js'), 'utf8');
const styleCss = fs.readFileSync(path.join(ROOT, 'app/renderer/style.css'), 'utf8');
check(/function foldBranch\(/.test(bvSrc) && /function revealTopic\(/.test(bvSrc) && /function stepVisibleTopic\(/.test(bvSrc)
  && bvSrc.includes('bmuser') && bvSrc.includes('Show next 500') && bvSrc.includes("addEventListener('keydown'")
  && bvSrc.includes("addEventListener('dblclick'") && bvSrc.includes('TimotheosTopicMenu.open'),
  'Book Module side panel imports Library outline tree, pagination, keyboard nav, user-module bar, splitter reset, and topic context menu');
check(/function openTopicContextMenu\(/.test(modSrc) && /function renameTopicDialog\(/.test(modSrc) && /function moveTopicLocationDialog\(/.test(modSrc)
  && modSrc.includes("addEventListener('contextmenu'") && /targetPid/.test(usermodSrc) && /Cannot move a topic into one of its own sub-topics/.test(usermodSrc),
  'Library and Book Module panels share right-click topic rename & cycle-safe move-location support');
check(/\.bmbody\[data-lh="1"\][\s\S]{0,160}p\.rvp[\s\S]{0,120}line-height:\s*var\(--bm-lh\)\s*!important/.test(wbCss)
  && bvSrc.includes("bodyEl.style.setProperty('--bm-lh'") && /\.topics\s+li\s*\{[^}]*line-height:\s*1\.35;/.test(styleCss),
  'Book Module line spacing overrides RVF/RTF paragraph defaults via --bm-lh and .topics li uses crisp 1.35 line-height');
check(/a\.vrefPopupMax\s*=\s*\{\s*w,\s*h\s*\}/.test(appSrc)
  && /savedMax\s*=\s*\(TimotheosOptions\.appearance\(\)\.vrefPopupMax\)/.test(appSrc)
  && /data-pz-reset/.test(appSrc),
  'vref link popups persist user-resized max size (vrefPopupMax) while keeping minimum size automated and offering ↺ reset');

// 8. Simulate multi-instance Book Module array registration via dock.js sandbox
const ctx = {
  window: { addEventListener: () => {} },
  document: { addEventListener: () => {}, documentElement: { classList: { contains: () => false } } }
};
vm.runInNewContext(dockSrc, ctx, { filename: 'dock.js' });
check(typeof ctx.window.TimotheosDock.closeBookModView === 'function' && ctx.window.TimotheosDock.isBookMod('bm2'),
  'dock.js exports closeBookModView and isBookMod helper');

// 9. Book Module close commits immediately, duplicate singleton panel guard, and quick voice switcher dropdown
check(/TimotheosDock\.closeBookModView\(i,\s*oldLen\)[\s\S]*?TimotheosDock\.register\(\{\s*id:\s*'bm'\s*\+\s*k[\s\S]*?TimotheosDock\.remove\('bm'\s*\+\s*\(oldLen\s*-\s*1\)\)/.test(bvSrc),
  'bookview.js close(i) re-registers shifted bm* panels and calls TimotheosDock.remove() so closing commits immediately');
check(/onlyIfHidden/.test(dockSrc) && /isAlreadyOpen/.test(optSrc) && /TimotheosMultiPanels\.add/.test(dockSrc) && /TimotheosMultiPanels\.add/.test(optSrc),
  'dock.js and options.js spawn independent multi-instance panels instead of closing existing panels when adding another of the same type');
check(/async function openVoiceMenu\(/.test(speechSrc) && /openVoiceMenu/.test(appSrc)
  && /class="bvvoice"/.test(appSrc) && /class="lbtn bmvoice tts-dd"/.test(bvSrc)
  && /id="libVoice"/.test(html) && /#libVoice/.test(modSrc),
  'voice dropdown arrow beside speaker icon wired in Bible View, Book Module, and Library via TimotheosSpeech.openVoiceMenu');

// 10. Batch fixes: vref popup renderChapter, panel-anchored #ttsbar, navy_paper .upnotes light text, text-only panel zoom, delta bmsplitter
const TWRenderMod = require(path.join(ROOT, 'app/renderer/render.js'));
const vprevSample = TWRenderMod.renderChapter([{ v: 2, cells: ['<PI1>Because we were born by mere chance,'] }], {}, {}, { col: 0, curV: -1, b: 69, vnPos: 'inline' });
check(/TWRender\.renderChapter\(colRows/.test(appSrc) && /\.vprev\s+sup\.vnum/.test(wbCss)
  && /<div class="pblk"[^>]*data-pi="1"[^>]*><span class="pv"[^>]*><sup class="vnum">2<\/sup>Because we were born/.test(vprevSample),
  'versePreview uses TWRender.renderChapter so verse numbers stay inline inside poetry/indented blocks');
check(/function setBarHost\(/.test(speechSrc) && /function positionBar\(/.test(speechSrc) && /new ResizeObserver/.test(speechSrc),
  'speech-ui.js anchors #ttsbar play pill to the bottom of the active panel and tracks resizes');
check(/:root\[data-skin="navy_paper"\]\s*\.modal\s*\.box\s*\.upnotes[\s\S]{0,160}color:\s*#edf1f6/.test(wbCss),
  'navy_paper skin renders .upnotes and pre with light #edf1f6 text');
check(/function applyTextZoomEl\(/.test(appSrc) && /el\.style\.zoom\s*=\s*''/.test(appSrc)
  && /\[data-pz="1"\]/.test(wbCss) && /lib:\s*\['#libBody',\s*'#libFeed'\]/.test(appSrc),
  'non-Bible panel zoom scales text size only via --pz / font-size instead of CSS style.zoom');
check(/w0\s*\+\s*ev\.clientX\s*-\s*x0/.test(bvSrc) && /sideEl\.offsetWidth/.test(bvSrc),
  'Book Module sidebar divider uses pointer-delta math (w0 + ev.clientX - x0) to track the cursor accurately');
check(/\.bmsplit\.bm-noside\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*!important;\s*\}/.test(wbCss),
  'Retracted Book Module sidebar collapses to single minmax(0, 1fr) track so .bmbody fills full width');

// 11. All-platform search verse menus, Android full-search pinch-zoom, phone search back-nav, cross-Bible fallback
const searchUiSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/search-ui.js'), 'utf8');
const puiCss = fs.readFileSync(path.join(ROOT, 'app/renderer/pui.css'), 'utf8');
check(/function wireSearchLongHold\(/.test(searchUiSrc) && /openHitMenu/.test(puiSrc) && /html\.sk #ctxMenu\s*\{\s*z-index:\s*105/.test(puiCss),
  'Bible word/verse search results support right-click & long-hold menu across PC and mobile with ctxMenu above pages');
check(/#searchResults,\s*#vsResults,\s*#bsResults/.test(appSrc) && /html\.sk #searchResults, html\.sk #vsResults, html\.sk #bsResults/.test(puiCss),
  'Android Full Bible Search results are pinch-to-zoomable via --mod-zoom');
check(/e\.t === 'search'/.test(puiSrc) && /timotheos-search-jump/.test(searchUiSrc) && /timotheos-search-jump/.test(puiSrc),
  'Phone Search pushes restorable search snapshot onto floating navigation pill Back/Forward stack');
check(/async function findBibleWithBook\(/.test(appSrc) && /switchPaneBible\(state\.active,\s*found\.id/.test(appSrc),
  'go() searches installed Bibles when target book (e.g. Sirach/OT) is missing from active Bible instead of jumping to first book');
const bsearchSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/bsearch-ui.js'), 'utf8');
check(/async function openSearchHit\(/.test(bvSrc) && /TimotheosBookViews\.openSearchHit\(/.test(bsearchSrc) && /if \(!first && nodeFirst\)/.test(bsearchSrc),
  'book search hits route to active Book Module panel (and Library when open) and center on the first match');

// 12. Maximize title-bar button, Library module persistence, pop-out re-dock, Greek/Hebrew font size offsets, Book Module title sync
const popSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/popwin.js'), 'utf8');
const mainSrc = fs.readFileSync(path.join(ROOT, 'app/main.js'), 'utf8');
check(/:not\(\[data-act="min"\]\):not\(\[data-act="max"\]\):not\(\[data-act="close"\]\)/.test(wbCss),
  'Minimize and Maximize/Restore buttons are directly visible on desktop panel title bars');
check(/async function restoreLibraryState\(/.test(modSrc) && /libState/.test(modSrc) && /restoreLibraryState/.test(appSrc),
  'Library panel persists and restores its last displayed module and topic on restart');
check(/function dockBack\(/.test(popSrc) && /win:dockBackPop/.test(mainSrc) && /data-act="redock"/.test(dockSrc) && /html\.popwin \.dcap \.dbtns > \.dbtn\[data-act="redock"\]/.test(wbCss),
  'Popped-out panel windows include a Dock back into main window action');
check(/id="greekSizeDelta"/.test(html) && /id="hebrewSizeDelta"/.test(html) && /greekSizeDelta:\s*0,\s*hebrewSizeDelta:\s*0/.test(optSrc) && /--greek-size-delta/.test(styleCss) && /--hebrew-size-delta/.test(styleCss),
  'Greek and Hebrew font size offset controls default to 0 pt and apply via CSS variables');
check(/grp\.querySelector\('\.dcap \.bmbible'\)/.test(bvSrc) && /syncTitle\(target,\s*\(runState\[target\]/.test(bvSrc),
  'Book Module header title syncs directly to the newly opened module on Book Search click');
const pskSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/panelskin-ui.js'), 'utf8');
check(/sticky:\s*true/.test(pskSrc) && /class="pskclose"/.test(pskSrc) && /'--heading'/.test(pskSrc)
  && /psktextfont/.test(pskSrc) && /pskuifont/.test(pskSrc) && /'--pbtn'/.test(pskSrc) && /\.pbtnc \.tb/.test(wbCss)
  && /\.dcap \.bvbible/.test(pskSrc) && /\.dcap \.bmbible/.test(pskSrc)
  && /\.pbgc \.bmbody/.test(wbCss) && /\.pheadc \.heading/.test(wbCss),
  'Panel own fonts & colours popup stays open until × is clicked, separates Bible/Reading font from Buttons & UI font/color, and fixes Tab name, Headings reset, and Book Module background');
const mpSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/multipanel.js'), 'utf8');
check(/<script src="multipanel\.js"><\/script>/.test(html)
  && /function buildLib\(/.test(mpSrc) && /function buildSearch\(/.test(mpSrc)
  && /function buildCmt\(/.test(mpSrc) && /function buildTree\(/.test(mpSrc)
  && /function buildStudy\(/.test(mpSrc) && /function buildPar\(/.test(mpSrc)
  && /TimotheosMultiPanels\.ensurePanes\(\)/.test(appSrc)
  && /TimotheosMultiPanels\.syncRef\(/.test(appSrc),
  'All panel types (Library, Search, Commentary, Bible Tree, My Study, Parallel Bibles) support multiple simultaneous instances via multipanel.js');
const { rvfToHtml } = require(path.join(ROOT, 'app/lib/rvf.js'));
const rvfSample = Buffer.concat([
  Buffer.from('-8 1 3 2\r\n0 1 0 9 0 "tw://dct.dictionarytemplate?t=', 'utf8'),
  Buffer.from('ἄλφα', 'utf8'),
  Buffer.from('"\r\n', 'utf8'),
  Buffer.from('ἄλφα', 'utf16le'),
  Buffer.from(') ', 'latin1')
]);
const rvfOut = rvfToHtml(rvfSample, { text: [{ jump: true }], para: [{}], list: [] });
check(rvfOut.includes('href="tw://dct.dictionarytemplate?t=ἄλφα"') && /function parseTwTextPopup\(/.test(modSrc) && /parseTwTextPopup/.test(appSrc),
  'RVF decodes UTF-8 Unicode tw:// link targets (e.g. ἄλφα) and modules.js/app.js handle tw://*.*?txt= text popups');
check(/async function confirmAndDeleteModule\(/.test(appSrc)
  && /data-a="delmod"/.test(appSrc) && /act === 'delmod'/.test(appSrc)
  && /class="lbtn bmdelmod"/.test(bvSrc) && /id="libDelMod"/.test(html)
  && /mp-lib-del/.test(mpSrc) && /onModuleDeleted/.test(modSrc),
  'Bible View, Book Module, and Library panels have a Trash delete button wired through confirmAndDeleteModule()');
const sideOvfSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/sideovf.js'), 'utf8');
const reportSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/report.js'), 'utf8');
check(/takeRecords\(\)/.test(sideOvfSrc) && /_lastHovfW/.test(sideOvfSrc) && /lgLastW/.test(modSrc),
  'sideovf.js and modules.js guard ResizeObserver/MutationObserver against infinite layout loops on side-panel toggle');
check(/crash-report\.json/.test(mainSrc) && /unresponsive/.test(mainSrc) && /render-process-gone/.test(mainSrc)
  && /main-thread stall/.test(reportSrc) && /function view\(/.test(reportSrc) && /aboutReportView/.test(appSrc),
  'Crash & hang tracker persists breadcrumbs, stalls, unresponsive/gone events to crash-report.json with About viewer');
check(!/:root\[data-skin="navy_paper"\]\s*\.modal\s*\.box\s+table\b\s*\{/.test(wbCss)
  && !/:root\[data-skin="navy_paper"\]\s*\.modal\s*\.box\s+\.aboutt\b\s*,/.test(wbCss)
  && /:root\[data-skin="navy_paper"\]\s*\.modal\s*\.box\s+button\.primary/.test(wbCss)
  && /:root\[data-skin="navy_paper"\]\s*\.dcap\s*\.dbtn\s*,[\s\S]{0,120}var\(--captext/.test(wbCss)
  && /:root\[data-skin="navy_paper"\]\.popwin\s*\.dcap\s*\.dbtn/.test(wbCss),
  'Navy & Paper Folder skin keeps transparent modal tables, icons, and panel caption buttons high-contrast');

check(/async function followSelfLink\(/.test(bvSrc)
  && /function moduleAt\(/.test(bvSrc)
  && /TimotheosBookViews\.moduleAt/.test(modSrc)
  && /TimotheosBookViews\.followSelfLink\(\+bmSec\.dataset\.bmi,\s*tgt\.id,\s*tgt\.tid,\s*tgt\.hash\)/.test(modSrc),
  'Book Module panel self-links ([self] and direct module ID) navigate inside the same Book panel instead of Library');

console.log(`book_module_panel: ${ok} ok, 0 failed`);
