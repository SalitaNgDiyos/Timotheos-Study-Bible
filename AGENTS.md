# Timotheos Study Bible — Agent Onboarding Guide (AGENTS.md)

This document onboards coding agents (Antigravity, Gemini, Codex, Claude, Cursor, etc.) to the **Timotheos Study Bible** repository so it can safely understand the architecture, follow all maintainer rules, run checks, and ship changes without breaking Desktop or Android builds.

---

## 1. Project Identity & Repository

| Field | Value |
| :--- | :--- |
| **App Name** | Timotheos Study Bible (`timotheos`) |
| **Repository** | `SalitaNgDiyos/Timotheos-Study-Bible` (remote URL may also redirect from `SalitaNgDiyos/Timotheos`) |
| **License** | `AGPL-3.0-or-later` (strictly enforced by `scripts/check-licence.mjs`) |
| **Author / Maintainer** | Bro. Ed / Edmund Valdez (`Edmund Valdez <46296587+SalitaNgDiyos@users.noreply.github.com>`) |
| **Android Package ID** | `org.timotheos.bible` |
| **Current `Neon` Version** | `0.6.201` (after `0.6.200` release) |
| **Local Repo Paths** | `~/Timotheos` (Debian / Linux Mint / Termux) or `/home/eddie/.gemini/antigravity/scratch/SalitaNgDiyos/Timotheos` |

### Supported Module Formats
Timotheos is a 100% offline-first Bible study application supporting:
- **theWord:** `.ont`, `.ot`, `.nt`, `.dct.twm`, `.cmt.twm`, `.gbk.twm`, `.dev.twm`, `.map.twm`, `.twzip`
- **e-Sword:** `.bbli`, `.bblx`, `.cmti`, `.cmtx`, `.dcti`, `.dctx`, `.topi`, `.topx`, `.refi`, `.refx`, `.devi`, `.devx`, `.lexi`, `.lexx`, `.mapi`, `.mapx`, `.hari`, `.harx`
- **USFM / USFX:** `.usfm`, `.sfm`, `.usfx`, `*_usfm.zip` (eBible.org)
- **MySword:** `.bbl.mybible`, `.mybible`
- **SWORD:** SWORD Bible and book modules (`app/lib/sword.js`, `app/lib/swordbook.js`)

---

## 2. Dual-Platform Architecture

Timotheos shares a **single vanilla JavaScript/CSS/HTML renderer** (`app/renderer/`) across two distinct host runtimes:

1. **Desktop (Linux, Windows, macOS) — Electron 37 (`electron@37.10.3`)**
   - Main process & IPC: `app/main.js`, `app/preload.js`
   - Node.js core libraries: `app/lib/`
   - Packaging: `build.js` + `@electron/packager` (`npm run build:electron:linux`, `npm run build:electron:win`)
2. **Android (Phone & Tablet) — Tauri 2 (`@tauri-apps/cli@^2.12.0`, `@tauri-apps/api@~2.12.0`)**
   - Rust backend & Android native glue: `src-tauri/`, `android/`
   - Browser/Tauri shim that adapts `app/lib/` and `TimotheosHost` for Android WebView: `tauri-shim/`
   - Web bundle builder: `npm run build:web` (`scripts/build-web.mjs` using `esbuild`, `sql.js`, `fflate`, `fzstd`, `7z-wasm`)
   - Android outputs: Google Play `.aab` (bundles `amb.nt`, `eng-Brenton`, `engemtv`, `eng-kjv`), free-store `.apk`, `EnglishPackage.apk`, and optional F-Droid `.apk`
   - Play Store metadata & privacy policy: `fastlane/`, `PRIVACY.md`

### Active Branches

| Branch | Purpose | Release Tag |
| :--- | :--- | :--- |
| `Neon` | Primary cross-platform line (Electron Desktop Linux/Windows + Tauri 2 Android) | `test` / version tags |
| `Timotheos-XPC` | Extended desktop PC workbench (Book Module panel, multi-instance panels, pop-out re-dock, Greek/Hebrew size offsets) | `timotheos-xpc` |
| `Timotheos-macOS` | Branched from `Timotheos-XPC` for macOS arm64 + x64 `.dmg` and `app.asar` updates | `timotheos-macos` |
| `Tablet-S` | Dedicated Android tablet build (verse-key `bookmod.lookup`, side-panel Parallel button) | `tablet-s` |

---

## 3. Repository Directory Map

| Path | Role |
| :--- | :--- |
| `app/main.js` & `app/preload.js` | Electron main process, IPC handlers (`modules:*`, `search`, `userdata`, file dialogs, auto-update, TV server) |
| `app/lib/` | Core offline Bible engine: parsers (`theword.js`, `esword.js`, `usfm.js`, `mysword.js`, `sword.js`, `rtf.js`, `rvf.js`), SQLite (`sqlite.js`), search (`search.js`, `booksearch.js`), archive import (`archive.js`, `archivescan.js`, `importer.js`, `zip.js`), library/notes/sync (`library.js`, `userdata.js`, `notebook.js`, `sync.js`, `fullbackup.js`, `studybackup.js`), canon/refs (`canon.js`, `refs.js`, `xrefs.js`), TTS & TV (`linuxtts.js`, `tv-server.js`) |
| `app/renderer/` | Shared UI for Desktop and Android: `index.html`, `app.js`, `dock.js` (desktop tiling/docking workbench), `pui.js` & `pui.css` (phone UI sheets, pages, `borrow()` panel bridge, floating nav pill), `skins.js` & `skins.css` & `skin-a.js` (Quiet Reader / phone skins), `search-ui.js` & `bsearch-ui.js`, `download.js` (SalitaNgDiyos Official GitHub + WordModules + eBible.org + custom repos), `modules.js`, `parallel.js`, `study.js`, `options.js`, `speech-ui.js`, `tv-present.js`, `guide.html` (in-app User Guide) |
| `src-tauri/` & `android/` | Tauri 2 Rust host, Cargo manifests, Android signing/packaging config |
| `tauri-shim/` | Compatibility bridge exposing Electron-style `api` and `TimotheosHost` to `app/renderer/` inside Android WebView |
| `scripts/` | `build-web.mjs`, `check-licence.mjs`, `add-headers.py`, `gen-third-party.py`, `sign-apks.sh`, `sync-wiki.mjs` |
| `test/unit/` | Standalone Node.js unit tests (`download.test.js`, `dock.test.js`, `search_scopes.test.js`, `subfolders.test.js`, `archivescan.test.js`, `bigzip.test.js`, etc.) |
| `.github/workflows/` | `build.yml` (Linux, Windows, Android CI + draft release), `fix-notes.yml`, `nightly-release.yml`, `sync-wiki.yml` |
| `WHATSNEW.txt` & `release-notes/` | Current version changelog (`WHATSNEW.txt`) and archived per-version notes (`release-notes/<ver>.txt`) |

---

## 4. Key Architectural Invariants & Gotchas

1. **Phone UI `borrow()` vs. Desktop `TimotheosDock` (`pui.js` & `dock.js`):**
   - Phone pages (like Search, Commentary, My Study, Parallel Bibles) temporarily borrow desktop DOM panels (`#tab-search`, `#tab-par`, etc.) into `.ppage .pgbody`.
   - Borrowed elements carry `dataset.puiBorrowed = '1'`. `dock.js` (`render()` and `groupEl()`) MUST skip any element with `dataset.puiBorrowed === '1'` so dock refreshes never yank an active panel out of an open phone page.
2. **Download Modules Sync (`app/renderer/download.js`):**
   - `state.allModules` is the single source of truth for whether a module is `Installed`.
   - Official GitHub release assets are keyed by **both** normalized module name AND format (`moduleAssetKey` = `<modKey>|<format>`) so multi-format releases (`AMBNT+.nt`, `AMBNT+.bbli`, `AMBNT+.usfm`) never collide.
   - `TimotheosDownload.onModuleDeleted()` must be called whenever a module is deleted in Module Manager (`app.js`) to prune `officialModVersions`, `ignoredModUpdates`, and `ambLiveVersion`.
3. **Android WebView Performance & Boot Safety:**
   - Avoid heavy synchronous work, startup GitHub scraping, or blocking welcome prompts before app state finishes loading.
   - Avoid `container-type: inline-size` combined with `overflow: hidden !important` inside `.fullpanel` on Android WebView (can collapse/clip scrolled content).
4. **Module Scanning & Archives:**
   - Recursive folder scanning supports up to 256 levels and skips entries starting with `-` or `.`.
   - Large ZIPs use disk streaming (`bigzip.test.js`); `7z-wasm` calls must guard exit codes and exceptions cleanly.
5. **SPDX Licence Headers:**
   - Every new or edited source file must carry the `SPDX-License-Identifier: AGPL-3.0-or-later` header. Always run `node scripts/check-licence.mjs` before committing.

---

## 5. Mandatory Maintainer Workflow Rules

Follow these rules strictly on every task:

1. **Batching Rule (TODO First, Wait for `build`):**
   - When the maintainer requests changes or bug fixes, **log them to a numbered TODO list first**.
   - Do **not** edit code, bump versions, commit, or push until the maintainer explicitly says **`build`** (or explicitly instructs immediate execution).
   - Reset TODO numbering back to `#1` after each release.
2. **Plain-English Communication:**
   - The maintainer focuses on product direction, Bible translation, and module quality rather than reading raw code. Explain technical decisions, root causes, and changes in clear, concise plain English.
   - Always state clearly what was **verified locally / on CI** versus what still needs **testing on real hardware**.
3. **Git Commit Attribution & Branch Hygiene:**
   - Commit strictly as:
     ```
     Edmund Valdez <46296587+SalitaNgDiyos@users.noreply.github.com>
     ```
   - **Never** include AI/assistant names, `Co-Authored-By` trailers, or session links in commit messages or code comments.
   - Use **`[android-only]`** or **`[pc-only]`** at the **end** of the commit subject when changes only affect one platform so GitHub Actions skips unnecessary builds (placing `[...]` at the end prevents `git am` from stripping it).
4. **Versioning & Release Notes:**
   - CI automatically bumps the version by `+0.0.1` after a release is published (check `package.json` first before bumping manually).
   - When bumping manually, update all **6** version locations together:
     1. `package.json`
     2. `package-lock.json` (both root `version` and `packages[""].version`)
     3. `src-tauri/tauri.conf.json`
     4. `src-tauri/Cargo.toml`
     5. `src-tauri/Cargo.lock` (`timotheos` package entry)
     6. `app/renderer/app.js`
   - Update `WHATSNEW.txt` (starting with `Timotheos <ver>`, containing **only** that version's changes—never stacking older versions) and mirror the exact same content in `release-notes/<ver>.txt`. Use plain hyphens or periods instead of em-dashes or en-dashes.
   - Update `app/renderer/guide.html` (desktop `#guide` and phone `#guideP` sections) whenever user-facing features change.
5. **Cross-App Data Safety:**
   - Never destructively overwrite user study data (`userdata`, highlights, notes, bookmarks, reading plans) or companion app files (The Bible Maker `.tbm`/`.ibpatch`).

---

## 6. Local Verification Commands

Run these checks from the repository root before every commit or push:

```bash
# 1. Syntax-check modified renderer/lib JS files
node --check app/renderer/download.js
node --check app/renderer/app.js
node --check app/renderer/pui.js
node --check app/renderer/dock.js
node --check app/renderer/search-ui.js

# 2. Run core unit tests
node test/unit/download.test.js
node test/unit/dock.test.js
node test/unit/search_scopes.test.js
node test/unit/subfolders.test.js
node test/unit/archivescan.test.js
node test/unit/bigzip.test.js

# 3. Verify AGPL-3.0-or-later licence headers & third-party notices
node scripts/check-licence.mjs
```

### Quick Local Run / Build Commands

```bash
# Run Electron Desktop locally
npm run start:electron

# Build Tauri web bundle (used by Android)
npm run build:web

# Build Desktop packages locally
npm run build:electron:linux
npm run build:electron:win
```

### CI Verification After Pushing
After pushing to `Neon`, check GitHub Actions (`Build Timotheos` in `.github/workflows/build.yml`) via `gh run list --branch Neon --limit 5` or the GitHub Actions tab to verify `changes`, `linux`, `windows`, `android`, and `draft` jobs all pass.
