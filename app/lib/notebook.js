/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// "My Topical Verses": the verses the user gathered by topic, shown as a dictionary that is always up to date.
// (0.6.143: they have their own store in the study data, topical{"b.c.v": {...}}; plain notes stay in notes{}.) An entry per verse:  {topic, stmt, html, t}
//   topic  level 1, a short name ("Faith", "Holy Spirit")
//   subs   level 2, up to 4 subtopics ("Faith", "Grace › Free gift" = Free gift inside Grace); `stmt` keeps the first one for older versions
//   html   level 3, the explanation (what was learned from the verse)
// An entry without a topic is left out of My Topical Verses until it gets one.
const canon = require('./canon');

const E = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = h => String(h || '').replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
/** the form a topic is compared in: case, accents and extra spaces do not matter */
const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const idOf = t => 't:' + norm(t);
function refName(b, c, v) { let n; try { n = canon.book(b).name; } catch (e) { n = 'Book ' + b; } return `${n} ${c}:${v}`; }

/* A subtopic can sit inside another subtopic, as deep as you like. It is kept as a path: "Grace › Free gift"
   is "Free gift" inside "Grace". A subtopic with no "›" is directly under the topic, as before. */
const SEP = ' › ';
const parts = p => String(p || '').split('›').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
const tidyPath = p => parts(p).join(SEP);
/** the sub-topics of a note (up to 4). Notes saved as 0.6.51 / 0.6.52 had one "statement": it counts as the first sub-topic. */
function subsOf(n) {
  const raw = Array.isArray(n && n.subs) && n.subs.length ? n.subs : (n && n.stmt ? [n.stmt] : []);
  const out = [], seen = new Set();
  for (const x of raw) { const t = tidyPath(x); if (t && !seen.has(norm(t))) { seen.add(norm(t)); out.push(t); } }
  return out.slice(0, 4);
}
const subId = (topic, sub) => 't:' + norm(topic) + '|' + norm(tidyPath(sub));

/** notes with a topic, grouped by topic and then by sub-topic:
 *  [{ id, topic, items: [note], subs: [{ id, pid, sub, path, depth, items: [note], all: [note] }] }] alphabetical;
 *  subs come in outline order (a subtopic, then the ones inside it); `sub` is the name, `path` the whole way down from the topic,
 *  `items` the notes filed right there, `all` those and the notes of everything inside it. note = { k, b, c, v, ref, subs, html, t } */
function group(notes) {
  const by = new Map();
  for (const [k, n] of Object.entries(notes || {})) {
    if (!n || !String(n.topic || '').trim()) continue;
    const [b, c, v] = k.split('.').map(x => parseInt(x, 10)); if (!b || !c || !v) continue;   // a word note's key goes on after the verse (b.c.v~…)
    const id = idOf(n.topic);
    let g = by.get(id);
    if (!g) by.set(id, g = { id, topic: String(n.topic).replace(/\s+/g, ' ').trim(), items: [], newest: 0, sm: new Map() });
    if ((n.t || 0) > g.newest) { g.newest = n.t || 0; g.topic = String(n.topic).replace(/\s+/g, ' ').trim(); }   // the spelling used last names the topic
    const it = { k, b, c, v, ref: refName(b, c, v), subs: subsOf(n), html: String(n.html || ''), t: n.t || 0, cite: n.cite || null, word: n.word || '' };
    g.items.push(it);
    for (const sub of it.subs) {
      const P = parts(sub);
      for (let i = 1; i <= P.length; i++) {   // the subtopic and every subtopic it sits inside
        const sid = norm(P.slice(0, i).join(SEP)); let sg = g.sm.get(sid);
        if (!sg) g.sm.set(sid, sg = { key: sid, parent: i > 1 ? norm(P.slice(0, i - 1).join(SEP)) : '', depth: i - 1, sub: P[i - 1], items: [], all: [], newest: -1 });
        if (it.t >= sg.newest) { sg.newest = it.t; sg.sub = P[i - 1]; }
        if (!sg.all.includes(it)) sg.all.push(it);
        if (i === P.length && !sg.items.includes(it)) sg.items.push(it);
      }
    }
  }
  const order = (x, y) => canon.orderKey(x.b) - canon.orderKey(y.b) || x.b - y.b || x.c - y.c || x.v - y.v;
  const out = [...by.values()];
  for (const g of out) {
    g.items.sort(order);
    const kids = new Map(); for (const sg of g.sm.values()) (kids.get(sg.parent) || kids.set(sg.parent, []).get(sg.parent)).push(sg);
    const list = [];
    const walk = (key, path, pid) => {
      for (const sg of (kids.get(key) || []).sort((a, z) => norm(a.sub).localeCompare(norm(z.sub)))) {
        const p = path ? path + SEP + sg.sub : sg.sub;
        const node = { id: subId(g.topic, p), pid, sub: sg.sub, path: p, depth: sg.depth, items: sg.items.sort(order), all: sg.all.sort(order) };
        list.push(node); walk(sg.key, p, node.id);
      }
    };
    walk('', '', g.id);
    g.subs = list; delete g.sm;
  }
  return out.sort((a, z) => norm(a.topic).localeCompare(norm(z.topic)));
}

/* each note shows its full citation (0.6.141): the reference with the Bible in brackets (it opens the verse), then the verse text.
   A note saved before the Verse section existed gets the verse of the Bible being read (filled in by the page: data-cite). */
const citeName = it => { const r = it.cite && it.cite.r; if (r && r.b) return `${canon.book(r.b).name} ${r.c}:${r.v}${r.v2 && r.v2 > r.v ? '-' + r.v2 : ''}`; return (it.cite && it.cite.ref) || it.ref; };
const citeLink = it => { const r = (it.cite && it.cite.r && it.cite.r.b) ? it.cite.r : it; return `<a class="link" data-href="tw://bible.*?id=${r.b}.${r.c}.${r.v}">${E(citeName(it))}${it.cite && it.cite.babbr ? ' (' + E(it.cite.babbr) + ')' : ''}</a>`; };
/* On the Library page (not in an exported dictionary) each note has Edit and Delete buttons and each heading a Rename button; the page
   script (study.js learningAction) answers them. EDIT is true only while the Library page is being made. */
let EDIT = false;
const tools = it => !EDIT ? '' : `<span class="nbtools"><button type="button" class="nbbtn" data-nb="edit" data-nk="${E(it.k)}" title="Edit this note: text, verse, topic or subtopic (move it)" aria-label="Edit this note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button><button type="button" class="nbbtn" data-nb="del" data-nk="${E(it.k)}" title="Delete this note" aria-label="Delete this note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5"/></svg></button></span>`;
const renameBtn = (topic, path, what) => !EDIT ? '' : ` <button type="button" class="nbbtn nbren" data-nb="rename" data-t="${E(topic)}" data-p="${E(path)}" title="Rename this ${what}" aria-label="Rename this ${what}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button>`;
const noteHtml = it => `<p class="nbref">${tools(it)}${it.word ? `<b>“${E(it.word)}”</b> · ` : ''}${citeLink(it)}</p>${it.cite && it.cite.text ? `<p class="nbcite">${E(it.cite.text)}</p>` : `<p class="nbcite" data-cite="${it.b}.${it.c}.${it.v}"></p>`}${it.html.trim() ? `<div class="nbbody">${it.html}</div>` : ''}`;
/** the notes of a subtopic and, under their own headings, of the subtopics inside it */
function nodeHtml(g, sg, top) {
  const h = Math.min(6, 3 + sg.depth - top);
  const inside = g.subs.filter(x => x.pid === sg.id);
  const own = sg.items.map(noteHtml).join('<hr>');
  return `<h${h}>${E(sg.sub)}${renameBtn(g.topic, sg.path, 'subtopic')}</h${h}>${own}${inside.map(x => nodeHtml(g, x, top)).join('')}`;
}
/** the page of a topic: its sub-topics (with the ones inside them), and under each one the notes with their verses and explanations */
function topicHtml(g) {
  const parts = g.subs.filter(sg => sg.pid === g.id).map(sg => nodeHtml(g, sg, 0));
  const bare = g.items.filter(it => !it.subs.length);
  if (bare.length) parts.push(`<h3>Notes</h3>${bare.map(noteHtml).join('<hr>')}`);
  return `<div class="nbpage">${EDIT ? `<p class="nbbar">${renameBtn(g.topic, '', 'topic').trim()} <span class="small">Rename this topic; the buttons on each note edit, move or delete it</span></p>` : ''}${parts.join('')}</div>`;   // no count line and no module name above the topic (0.6.141)
}
/** the page of one sub-topic of a topic: its notes, then the subtopics inside it */
function subHtml(g, sg) {
  const inside = g.subs.filter(x => x.pid === sg.id);
  return `<div class="nbpage">${EDIT ? `<p class="nbbar">${renameBtn(g.topic, sg.path, 'subtopic').trim()} <span class="small">Rename this subtopic</span></p>` : ''}${sg.items.map(noteHtml).join('<hr>')}${inside.map(x => nodeHtml(g, x, sg.depth + 1)).join('')}</div>`;
}

/** a dictionary module made from the notes, read fresh on every call (getNotes gives the current notes) */
function makeModule(getNotes) {
  const groups = () => group(getNotes() || {});
  const find = id => { for (const g of groups()) { if (g.id === id) return { g }; const sg = g.subs.find(x => x.id === id); if (sg) return { g, sg }; } return null; };
  const entries = () => { const o = []; for (const g of groups()) { o.push({ id: g.id, pid: 0, subject: g.topic }); for (const sg of g.subs) o.push({ id: sg.id, pid: sg.pid, subject: sg.sub }); } return o; };
  const mod = {
    locked: false, kind: 'dictionary', format: 'Timotheos', title: 'My Topical Verses', abbr: 'MyTopical', user: false, notebook: true,
    description: 'Your topical verses, gathered by topic and subtopic. It grows as you add verses.',
    author: '', about: '<p><b>My Topical Verses</b> holds the verses you gathered by topic. Each topic lists its subtopics, and under each subtopic the verses and your explanations.</p><p>Add to it with <b>Add to My Topical Verses</b> in the verse right-click menu. Your plain notes stay in My Study. To share it, use <b>Export as a dictionary (.dct.twm)</b> in My Study, Notes.</p>',
    get totalTopics() { return groups().length; },
    topics: entries,
    topic(id) {
      const f = find(id); if (!f) return null;
      EDIT = true;   // this page is shown in the Library, where it can be edited
      try { return f.sg ? { id, subject: `${f.g.topic} › ${f.sg.path}`, html: subHtml(f.g, f.sg) } : { id, subject: f.g.topic, html: topicHtml(f.g) }; } finally { EDIT = false; }
    },
    /** topics and subtopics with the typed text; a subtopic hit is shown as "Topic › Subtopic" */
    searchTopics(q, limit = 300) {
      const l = norm(q); if (!l) return groups().map(g => ({ id: g.id, pid: 0, subject: g.topic })).slice(0, limit);
      const head = [], name = [], sub = [];
      for (const g of groups()) {
        const t = norm(g.topic);
        if (t.startsWith(l)) head.push({ id: g.id, pid: 0, subject: g.topic });
        else if (t.includes(l)) name.push({ id: g.id, pid: 0, subject: g.topic });
        for (const sg of g.subs) if (norm(sg.sub).includes(l)) sub.push({ id: sg.id, pid: 0, subject: `${g.topic} › ${sg.path}` });
      }
      return head.concat(name, sub).slice(0, limit);
    },
    lookup(key) { return mod.topic(idOf(key)); },
    findWord(w) { const g = find(idOf(w)); return g && !g.sg ? [{ id: g.g.id, subject: g.g.topic, exact: true }] : []; },
    forVerse: () => null, verseMarks: () => new Set(), today: () => [],
    *texts() { for (const g of groups()) yield { id: g.id, subject: g.topic, text: g.subs.map(sg => sg.path).join(', ') + '\n' + g.items.map(it => `${it.subs.join(', ')}\n${it.ref}\n${plain(it.html)}`).join('\n\n') }; },
    close() {},
  };
  return mod;
}

module.exports = { group, topicHtml, subHtml, subsOf, subId, tidyPath, SEP, makeModule, norm, plain, NOTEBOOK_ID: 'nb:My Topical Verses' };
