# Oracle Field Service (OFS) Plugin Reference Template

[![Release](https://img.shields.io/github/v/release/saikumargudelly/oracle-field-service-plugin-template?label=Release&color=c15c3d)](https://github.com/saikumargudelly/oracle-field-service-plugin-template/releases)
[![Download plugin.zip](https://img.shields.io/badge/Download-plugin.zip-2e7d32?logo=files&logoColor=white)](https://github.com/saikumargudelly/oracle-field-service-plugin-template/raw/main/plugin.zip)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Oracle Hosted Archive](https://img.shields.io/badge/OFS%20Archive-5%20Files%20%7C%20%3C20%20KB-4a4542)](dev/package.js)

A lightweight, zero-dependency starter template for building **Oracle Field Service (OFS)** plugins using native ES modules, Oracle Redwood styling, and strict `postMessage` security — packaged into an Oracle-compliant **5-file Hosted Plugin Archive**.

> **Quick Download:** [Download `plugin.zip` (v2.0.0)](https://github.com/saikumargudelly/oracle-field-service-plugin-template/raw/main/plugin.zip) — ready to upload directly in **OFS Configuration &rarr; Forms &amp; Plugins &rarr; Add Plugin (Plugin Archive)**.

## Repository Structure

| Path | Purpose | Shipped in `plugin.zip`? |
| :--- | :--- | :---: |
| `index.html` | Plugin UI shell, static status card, `#tool-slots` mount, `[data-ofs-field]` form | Yes |
| `style.css` | Oracle Redwood design tokens & responsive styles | Yes |
| `ofs-core.js` | DOM-free core: security, scoped storage, RPC, 26A OAuth/REST, `OfsBridge` | Yes |
| `ofs-tools.js` | Opt-in `TOOL_REGISTRY` (`barcode`, `camera`, `location`, `signature`, `handoff`, `parts`, `restClient`) | Yes |
| `app.js` | Beginner `PLUGIN_CONFIG` block + thin UI controller (`OfsPluginApp`) | Yes |
| `dev/mock-host.html` | Local OFS parent-frame simulator (26A scopes, entities, `allowedProcedures`, RPC errors) | No |
| `dev/package.js` | Builds and validates Oracle-compliant `plugin.zip` | No |
| `test/plugin.test.js` | Native Node.js ESM unit tests (`node --test`) | No |

---

## Oracle Hosted Plugin Archive Rules

`dev/package.js` automatically enforces Oracle's Hosted Plugin Archive constraints:
- **&le; 10 entries** in `plugin.zip` (including directories; this template ships **5** flat root files and **0** subdirectories)
- **`index.html` at archive root**
- **&lt; 500 KB** total ZIP size (`512,000` bytes)
- **&lt; 1 MB** per individual file (`1,048,576` bytes)
- **Allowed extensions only:** `.html`, `.css`, `.js`, `.appcache`, `.jpg`, `.jpeg`, `.png`, `.gif`, `.svg`
- **Zero external npm dependencies or bundlers**

---

## 3-Step Quick Start

### 1. Configure Your Plugin (`app.js`)
Edit `PLUGIN_CONFIG` at the top of [`app.js`](app.js) to set `pluginTag`, `defaultEntity`, and `enabledTools`.
* To disable any tool, remove its name from `PLUGIN_CONFIG.enabledTools`.
* To add form fields, add `data-ofs-field="YOUR_PROPERTY"` to inputs in `index.html`.

### 2. Test Locally with the Mock Host (`dev/mock-host.html`)
Serve the repository over HTTP (ES modules require an HTTP server, not `file://`):
```bash
npx serve .
```
Open `http://localhost:3000/dev/mock-host.html` to test `open.entity` (`activity`, `inventory`, `resource`), `allowedProcedures` toggles, 26A `getAccessTokenByScope`, `updateResult`, `wakeup`, and simulated RPC errors.

### 3. Package & Upload (`npm run package`)
Run tests and build `plugin.zip`:
```bash
npm test
npm run package
```
Upload the generated `plugin.zip` in **OFS Configuration &rarr; Forms &amp; Plugins &rarr; Add Plugin (Plugin Archive)**.

---

## Choose Your Starting Mode

- **Beginner / Minimal Starter:** Edit `PLUGIN_CONFIG.enabledTools` in [`app.js`](app.js) (e.g., `["barcode"]` or `[]`) and add `[data-ofs-field]` inputs in [`index.html`](index.html).
- **Experienced / Framework Developers:** Import [`ofs-core.js`](ofs-core.js) directly as a standalone, DOM-free OFSC SDK (security, origin lock, RPC, 26A auth, scoped storage) into any custom UI or framework.

---

## Tool Placements & Environment Support

| Tool ID | OFS Procedure | Native iOS/Android | Desktop / Mobile Web |
| :--- | :--- | :--- | :--- |
| `barcode` | `scanBarcode` | Supported | Disabled unless allowed |
| `camera` | `takePhoto` | Supported | `<input type="file">` fallback |
| `location` | — | Browser Geolocation | Browser Geolocation |
| `signature` | — | HTML5 `<canvas>` | HTML5 `<canvas>` |
| `handoff` | `openLink`, `share`, `print` | Supported | `window.print()` fallback |
| `parts` | `searchParts`, `getPartsCatalogStructure` | Supported | Disabled unless allowed |
| `restClient` | `getAccessTokenByScope` / `getAccessToken` | Supported (needs CORS) | Supported (needs CORS) |

---

## Saving Tool Outputs (`propertyMap` + OFSC Available Properties)

By default, `camera`, `signature`, `barcode`, and `location` capture and preview locally. To persist any of them to OFS on submit:
1. Create the property in **OFS Configuration &rarr; Properties**.
2. Add it to your plugin's **Available Properties** in **Configuration &rarr; Forms &amp; Plugins**.
3. Set its exact label in `PLUGIN_CONFIG.propertyMap` at the top of [`app.js`](app.js):
   - **Camera (`photo`)**: Configure a **File / Image** property; sent as `{ fileName, fileContents: Blob }`.
   - **Signature (`signature`)**: Configure a **File** property with **GUI = Signature**; sent as a PNG Data URI (&le; 200 KB / 102,400 UTF-16 chars).
   - **Barcode / Location**: Configure **String** properties.

### Optional Offline Asset Caching (`sw.js`)
For full offline asset caching in OFS Mobile, you may add an optional Service Worker (`sw.js`) caching the 5 root files (`index.html`, `style.css`, `ofs-core.js`, `ofs-tools.js`, `app.js`). Keep total archive entries &le; 10.

### Reusable UI Primitives (`style.css`)
`style.css` provides token-driven, zero-dependency `.ofs-*` classes so adding new fields requires zero custom CSS:
- **Layout & Cards:** `.ofs-card`, `.ofs-stack`, `.ofs-row`, `.ofs-grid`, `.ofs-section-title`
- **Buttons:** `.ofs-btn` with `--primary`, `--secondary`, `--ghost`, `--danger`, `--sm`
- **Fields & View Rows:** `.ofs-field`, `.ofs-label`, `.ofs-input` (supports `:read-only`, `:disabled`, `[aria-invalid="true"]`), `.ofs-view-field`, `.ofs-view-value`, `.ofs-hint`, `.ofs-error`
- **Status & Media:** `.ofs-badge` (`--ok`, `--warn`, `--danger`, `--muted`), `.ofs-preview`, `.ofs-canvas`
