# Timotheos Add-on Developer Examples (Phase 1)

Timotheos supports modular, **free-to-use** add-on packages that run across **Windows, Linux, macOS, and Android**:

| File Type | Purpose | JavaScript Allowed? |
| :--- | :--- | :--- |
| **`.tmskin`** | Desktop & phone themes, Watchmaker phone presets, SVG icon packs | **No** (100% declarative & safe) |
| **`.tmfont`** | Bundled `.woff2` / `.ttf` / `.otf` script font packs | **No** (100% declarative & safe) |
| **`.tmx`** | Functional extensions (panels, formats, search, backup, sharing) | Yes (Phase 2 sandboxed API) |
| **`.tmpkg`** | Bundle containing multiple `.tmskin`, `.tmfont`, and `.tmx` files | Manifest only |

## Licensing Policy
Add-ons may use **any license as long as the add-on is free** to use and distribute (e.g., MIT, Apache-2.0, GPL/AGPL, CC-BY, OFL-1.1).

## How to Package an Add-on
Every add-on is a standard ZIP archive with `manifest.json` at the root:

```bash
cd docs/addon-examples/olive-parchment-skin
zip -r ../olive-parchment.tmskin manifest.json themes/
```

Then install `olive-parchment.tmskin` in Timotheos via:
- **Options → Add-ons → Install add-on…** (PC & Android), or
- **Drag and drop** the `.tmskin` / `.tmfont` file onto the Timotheos window (PC).
