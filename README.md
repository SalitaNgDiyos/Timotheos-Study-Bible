# Timotheos

Offline Bible study with **theWord**, **e-Sword** (unencrypted), **MySword**, **SWORD (CrossWire)**, **USFM**, and **USFX** modules. This branch (`Neon`) builds **Electron** desktop releases (Windows, Linux) and **Tauri 2** Android APKs.

- **Downloads:** [GitHub Releases](https://github.com/SalitaNgDiyos/Timotheos-Study-Bible/releases)
- **User Guide:** [Timotheos Wiki](https://github.com/SalitaNgDiyos/Timotheos-Study-Bible/wiki)

## Screenshots (Desktop)

| Skins & Firefox Themes | Customize / Create Skin | Panel Controls & 3D Icon Sets |
| :---: | :---: | :---: |
| <img src="docs/screenshots/desktop-options-skins-firefox.png" alt="Options Skin and Firefox Themes" width="260"> | <img src="docs/screenshots/desktop-options-create-skin.png" alt="Customize and Create Skin Editor" width="260"> | <img src="docs/screenshots/desktop-options-winctrl-iconsets.png" alt="Panel Window Controls and 13 Built-in Icon Sets" width="260"> |
| **Offline Natural Voices (Piper)** | **Backup & Restore (.tmbak)** | **Multi-Device PC Config Sync** |
| <img src="docs/screenshots/desktop-options-read-aloud-voices.png" alt="Read Aloud Offline Natural Voices" width="260"> | <img src="docs/screenshots/desktop-options-backup-restore.png" alt="Backup and Restore (.tmbak)" width="260"> | <img src="docs/screenshots/desktop-options-sync-pc.png" alt="Multi-Device PC Config Sync" width="260"> |

## Screenshots (Android)

| Quiet Reader (Dark) | Strong's Greek Lookup (AMB Light) | Verse Menu (AMB Light) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/android-quiet-reader.jpg" alt="Quiet Reader on Android" width="210"> | <img src="docs/screenshots/android-strongs-lookup.jpg" alt="Strong's Greek lexicon lookup over Ang Malayang Biblia" width="210"> | <img src="docs/screenshots/android-verse-menu.jpg" alt="Verse tools menu on Android" width="210"> |
| **Tools & Navigation** | **Offline Bible Search** | **Read Aloud Player** |
| <img src="docs/screenshots/android-tools-menu.jpg" alt="Tools and Navigation menu on Android" width="210"> | <img src="docs/screenshots/android-bible-search.jpg" alt="Offline Bible Search on Android" width="210"> | <img src="docs/screenshots/android-read-aloud.jpg" alt="Read Aloud player on Android" width="210"> |
| **Library Book Reader** | **In-App Module Downloads** | **Backup & Restore** |
| <img src="docs/screenshots/android-library-book.jpg" alt="Library Book Reader on Android" width="210"> | <img src="docs/screenshots/android-download-modules.jpg" alt="In-app module downloads from eBible.org" width="210"> | <img src="docs/screenshots/android-backup-restore.jpg" alt="Backup and Restore options on Android" width="210"> |

## Project layout & building

- `app/renderer/` – the screens (plain JavaScript, no framework)
- `app/main.js`, `app/lib/` – module readers, search, settings (Electron main process on desktop; also runs in the Android shim)
- `tauri-shim/` – lets that code run inside Tauri 2 on Android: it runs in a Web Worker and reaches files and SQLite databases
  through the Rust side (`src-tauri/src/lib.rs`, custom protocol `tfs://`)
- `scripts/build-web.mjs` – builds `dist/`
- `test/tauri/` – the UI checks (`bash test/tauri/all.sh`, needs `xvfb`)

Build: `npm ci`, then `npm run build:electron:linux` or `npm run build:electron:win` (desktop) or `npx tauri android build --apk` (Android, needs the Android SDK and NDK).
GitHub Actions builds all three (see `.github/workflows/build.yml`).

An older Electron-only branch lives on `electron-0.6`. That earlier edition was published under the MIT licence; versions
released from this branch are under the AGPL, as below.

## Licence

Copyright (C) 2026 Bro. Ed

Timotheos is free software, licensed under the **GNU Affero General Public License, version 3 or (at your option) any
later version** (`AGPL-3.0-or-later`). The full text is in [`LICENSE`](LICENSE).

You may, for any purpose, commercial or not:

- **use** it, free of charge;
- **study and change** it (the complete source code is in this repository);
- **share** it, changed or not, as long as you give the people who receive it the same freedoms: the licence, the
  copyright notices and the complete source code of your version, under the same licence.

There is no warranty. If you offer a changed Timotheos to users over a network, section 13 of the AGPL also applies:
those users must be able to get the source code of the version they are using.

### Getting the source code of a version

Every build is made from a commit of this repository, and the release it is published in is named with its build number
and that commit (`build-<number>-<commit>`). Check out that commit to get exactly the source of that program:
`git clone https://github.com/SalitaNgDiyos/Timotheos-Study-Bible` and `git checkout <commit>`. Each build's release also carries a `.zip` of the exact source it was built from,
so the source is handed out with every installer and APK. The program's **About** screen links
to the repository and shows the licence texts (**Legal**), so they travel with the program.

### Other notices

- [`THIRD-PARTY-LICENSES.md`](THIRD-PARTY-LICENSES.md): every third-party component built into the program, with its
  licence (all compatible with the AGPL). The bundled fonts keep the SIL Open Font License ([`app/renderer/fonts/LICENSES.txt`](app/renderer/fonts/LICENSES.txt)).
- [`NOTICE`](NOTICE): the name and logo are not covered by the software licence; user data and privacy; hosting and support.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) (contributions come in under the same licence, with a DCO sign-off),
  [`SECURITY.md`](SECURITY.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- Timotheos bundles one Bible, *Ang Malayang Biblia, Bagong Testamento* (AMB), included by its translator (see `NOTICE`).
  All other Bible and library modules you open (theWord, e-Sword, MySword, SWORD, USFM, USFX) are your own files and keep
  their publishers' licences; none is included.
