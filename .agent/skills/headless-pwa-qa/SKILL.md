---
name: headless-pwa-qa
description: Runs headless Chrome (puppeteer-core) visual, image-decoding, CloudFront HTTP CSP header, and Service Worker upgrade launch-stability verification for Clade Explorer when Chrome DevTools MCP cannot connect (e.g. DevToolsActivePort EPERM).
---

# Headless Chrome PWA & Launch-Stability QA Skill

## When to use this skill

1. Use after UI, CSS, image-pipeline, CSP, or Service Worker changes before deploying to `https://clade.kosterman.com/`.
1. Use when diagnosing launch flicker, reload loops, broken/cropped images, or production-only CSP errors.
1. Use when the `browser` subagent / Chrome DevTools MCP fails with `EPERM` reading `DevToolsActivePort`.

## Setup

- Chrome binary (macOS): `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`
- Cached `puppeteer-core`: locate with `ls ~/.npm/_npx/*/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js | head -n 1`
- Launch with `headless: true` and `args: ['--no-sandbox']` (disposable profile per run; never touch `~/Library/Application Support/Google/Chrome`).

## Verification Procedures

1. **Fetch Live HTTP Headers & Build IDs**:
   - Request `/`, `/index.html`, and `/sw.js` with `{ cache: 'no-store' }`.
   - Record the live `content-security-policy` HTTP response header (which intersects with `index.html`'s `<meta>` CSP) and verify `<meta name="clade-build-id">` matches `SW_BUILD_ID` across all three URLs.
2. **Simulate Returning-User SW Upgrade Against Local `dist/`**:
   - Serve `dist/` over an ephemeral `http://127.0.0.1:0` server injecting the exact live CloudFront `Content-Security-Policy` header on HTML responses.
   - First load with a synthetic `oldBuildId` in HTML and `/sw.js` until the old SW activates, and seed `localStorage` (`clade_explorer_absorbed_taxa_v2`) with stale entries (e.g. `imageUrl: null` or `thumb.wikimedia.org/.../800px-...`).
   - Switch the server to the real `dist/` (`newBuildId`) with ~350 ms delay on `/sw.js` and an icon asset.
   - Open a fresh page, observe `framenavigated`, `console` (`error`), `pageerror`, and `request` events for 4.5 seconds.
   - **Pass criteria**: `navCount === 1`, `errorCount === 0`, zero requests to blocked hosts (e.g. `thumb.wikimedia.org`), and bundled hero `<img>` reports `complete && naturalWidth > 0`.
3. **Visual & Multi-Viewport Check**:
   - Capture screenshots at mobile (`390×844`, `deviceScaleFactor: 2–3`) and desktop (`1280×800`) across `explore`, `search`, `journeys`, `game`, and `field-guide`, inspecting crop/focal framing (`objectPosition`), badge wrapping, and scroll overflow.
4. **Live Post-Deploy Probe**:
   - After `Deploy` completes, run two consecutive 4.5-second probes against `https://clade.kosterman.com/` (initial load + `page.reload()` with active SW) confirming `navCount === 1`, `errorCount === 0`, matching `buildId`, and `hasLoadingBanner === false`.
