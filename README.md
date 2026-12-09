# Oracle Field Service (OFS) Plugin Reference Template

[![Release](https://img.shields.io/github/v/release/saikumargudelly/oracle-field-service-plugin-template?label=Release&color=c15c3d)](https://github.com/saikumargudelly/oracle-field-service-plugin-template/releases)
[![Download plugin.zip](https://img.shields.io/badge/Download-plugin.zip-2e7d32?logo=files&logoColor=white)](https://github.com/saikumargudelly/oracle-field-service-plugin-template/releases/latest/download/plugin.zip)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Oracle Hosted Archive](https://img.shields.io/badge/OFS%20Archive-5%20Files%20%7C%20%3C20%20KB-4a4542)](dev/package.js)

A clean, zero-dependency starter template for building **Oracle Field Service (OFS)** plugins. It gives beginner and intermediate OFSC developers a working, production-safe foundation out of the box—no build tools, no npm runtime packages, and strict compliance with Oracle's Hosted Plugin Archive limits.

## What You Get

- **5-file Hosted Plugin Architecture:** Ships only `index.html`, `style.css`, `ofs-core.js`, `ofs-tools.js`, and `app.js` (< 20 KB total), matching Oracle's &le; 10 entry and < 500 KB archive rules.
- **Built-in Security:** Validates `window.parent` and trusted Oracle origins (`*.etadirect.com`, `*.oraclecloud.com`, `*.oracle.com`), escapes untrusted HTML, enforces 15s RPC timeouts, and keeps OAuth tokens strictly in memory.
- **Declarative Forms & Scoped Drafts:** Add `data-ofs-field="PROPERTY_LABEL"` to any input in `index.html` to auto-save drafts per entity/ID and submit updates on `close`.
- **Opt-in Tool Placements:** Pre-wired, `allowedProcedures`-gated tools for barcode scanning, camera capture, GPS, signature pad, handoff actions, parts catalog, and REST API calls.
- **Reusable Oracle Redwood UI:** Token-driven `.ofs-*` CSS classes in `style.css` that adapt cleanly across mobile, tablet, and desktop viewports.
- **Local OFS Simulator:** Test `open.entity` (`activity`, `inventory`, `resource`), `allowedProcedures`, 26A token scopes, and RPC errors locally in `dev/mock-host.html`.

---

## Quick Start

1. **Configure (`app.js`):** Edit `PLUGIN_CONFIG` at the top of [`app.js`](app.js) to set your `pluginTag`, `defaultEntity`, and `enabledTools`.
2. **Test Locally (`dev/mock-host.html`):** Serve the folder over HTTP (`npx serve .`) and open `http://localhost:3000/dev/mock-host.html`.
3. **Package & Upload:** Run `npm test` and `npm run package`, then upload `plugin.zip` in **OFS Configuration &rarr; Forms &amp; Plugins &rarr; Add Plugin (Plugin Archive)**.

### Choose Your Starting Mode

- **Beginner / Minimal Starter:** Edit `PLUGIN_CONFIG.enabledTools` in [`app.js`](app.js) (e.g., `["barcode"]` or `[]`) and add `[data-ofs-field]` inputs in [`index.html`](index.html).
- **Intermediate / Custom UI:** Import [`ofs-core.js`](ofs-core.js) directly as a standalone, DOM-free OFSC SDK (security, origin lock, RPC, 26A auth, scoped storage) into your own UI or framework.

---

## Repository Structure

| Path | Purpose | Shipped in `plugin.zip`? |
| :--- | :--- | :---: |
| [`index.html`](index.html) | Plugin UI shell, status card, `#tool-slots` mount, `[data-ofs-field]` form | Yes |
| [`style.css`](style.css) | Oracle Redwood tokens & responsive `.ofs-*` UI primitives | Yes |
| [`ofs-core.js`](ofs-core.js) | DOM-free core: security, scoped storage, RPC, 26A OAuth/REST, `OfsBridge` | Yes |
| [`ofs-tools.js`](ofs-tools.js) | Opt-in `TOOL_REGISTRY` (`barcode`, `camera`, `location`, `signature`, `handoff`, `parts`, `restClient`) | Yes |
| [`app.js`](app.js) | `PLUGIN_CONFIG` block + UI controller (`OfsPluginApp`) | Yes |
| [`dev/mock-host.html`](dev/mock-host.html) | Local OFS parent-frame simulator | No |
| [`dev/package.js`](dev/package.js) | Builds and validates Oracle-compliant `plugin.zip` | No |
| [`test/plugin.test.js`](test/plugin.test.js) | Native Node.js ESM unit tests (`node --test`) | No |

---

## Tool Placements & Saving Outputs

| Tool ID | OFS Procedure | Native iOS/Android | Desktop / Mobile Web |
| :--- | :--- | :--- | :--- |
| `barcode` | `scanBarcode` | Supported | Disabled unless allowed |
| `camera` | `takePhoto` | Supported (`Blob`) | `<input type="file">` fallback |
| `location` | — | Browser Geolocation | Browser Geolocation |
| `signature` | — | HTML5 `<canvas>` | HTML5 `<canvas>` |
| `handoff` | `openLink`, `share`, `print` | Supported | `window.print()` fallback |
| `parts` | `searchParts`, `getPartsCatalogStructure` | Supported | Disabled unless allowed |
| `restClient` | `getAccessTokenByScope` / `getAccessToken` | Supported (needs CORS) | Supported (needs CORS) |

By default, `camera`, `signature`, `barcode`, and `location` capture and preview locally. To save them to OFS on submit:
1. Create the property in **OFS Configuration &rarr; Properties** (use **File / Image** for `photo`, **File with GUI = Signature** for `signature`, and **String** for `barcode`/`location`).
2. Add the property to your plugin's **Available Properties** in **Configuration &rarr; Forms &amp; Plugins**.
3. Set its exact label in `PLUGIN_CONFIG.propertyMap` in [`app.js`](app.js).

---

## Reusable UI Primitives (`style.css`)

Add new editable or readonly fields without writing custom CSS:
- **Layout:** `.ofs-card`, `.ofs-stack`, `.ofs-row`, `.ofs-grid`, `.ofs-section-title`
- **Buttons:** `.ofs-btn` (`--primary`, `--secondary`, `--ghost`, `--danger`, `--sm`)
- **Fields:** `.ofs-field`, `.ofs-label`, `.ofs-input` (`:read-only`, `:disabled`, `[aria-invalid="true"]`), `.ofs-view-field`, `.ofs-view-value`, `.ofs-hint`, `.ofs-error`
- **Status & Media:** `.ofs-badge` (`--ok`, `--warn`, `--danger`, `--muted`), `.ofs-preview`, `.ofs-canvas`
