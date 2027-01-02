# Clade Explorer — Mobile-First PWA Roadmap

> **Target URL:** `https://clade.kosterman.com`
> **Product Direction:** One installable, responsive, 100% static client-side PWA (Android, iOS, desktop) treating the native Android companion app (`v8.0.2`) as the UX, dataset, and taxonomy source of truth, while integrating web-native deep-time paleogeography, OTOL v3 MRCA verification, offline CC0 silhouettes, URL deep-linking, and provenance auditing.
> **References:** [`AGENTS.md`](./AGENTS.md) · [`ARCHITECTURE.md`](./ARCHITECTURE.md) · [`docs/PARITY.md`](./docs/PARITY.md)

---

## Non-Negotiable Guardrails

- **Zero backend / zero secrets / zero tracking:** Pure client-side React 19 + TypeScript + Vite. Free, read-only, unauthenticated public scientific APIs only. No analytics, external font CDNs, cookies, accounts, AI calls, or embedded credentials.
- **Strict allowlist & CSP:** Every external request routes through `src/services/scientificApiClient.ts` against the 13-host allowlist locked in [`src/services/contracts.ts`](./src/services/contracts.ts), logging a structured provenance entry and per-item CC license/attribution.
- **Verification gate:** `npm run verify` (`tsc --noEmit && npm test && vite build`) must pass on every commit.
- **Public-repo hygiene:** Never commit cloud identifiers, bucket names, zone IDs, role ARNs, distribution IDs, personal emails, local filesystem paths, or parent-directory links.

---

## Phase 0: Repository Hygiene, Parity Specification & Shared Contract Lock

- [x] **0.1 Clean Stale Worktree & Merged Local Branches**
  - Verified `feat/taxon-thumbnails` was fully merged into `main`, removed the leftover worktree, and deleted all 5 merged local branches.
- [x] **0.2 Author Mobile-to-PWA Parity Specification**
  - Created [`docs/PARITY.md`](./docs/PARITY.md) covering every screen/dataset/repository in the native Android companion app (`v8.0.2`), 15 `node:test` taxonomy/UI invariants, dataset sizes & TS port strategy, exact 22 endpoint templates + 13 allowlisted HTTPS hosts + CORS/CSP rules, retained web-only features, navigation tree, and non-overlapping parallel workstreams.
- [x] **0.3 Lock Shared TypeScript Contracts (Type Stubs Only)**
  - Added pure type-only contract stubs in [`src/domain/contracts.ts`](./src/domain/contracts.ts), [`src/services/contracts.ts`](./src/services/contracts.ts), and [`src/domain/routeContracts.ts`](./src/domain/routeContracts.ts) compatible with Node `--experimental-strip-types`.
- [x] **0.4 Rewrite `ROADMAP.md` & Reconcile `ARCHITECTURE.md`**
  - Aligned [`ROADMAP.md`](./ROADMAP.md) and [`ARCHITECTURE.md`](./ARCHITECTURE.md) with the React 19 baseline and mobile-first PWA convergence plan.

---

## Phase 1: Mobile-First Domain, Data, Services & UI Overhaul

Execute via parallel workstreams against the locked Phase 0 contracts (exact file ownership in [`docs/PARITY.md`](./docs/PARITY.md) §6.3):

- [x] **1.1 Seed Datasets & Discovery Content (`WS-1`)**
  - Port the 127 mobile seed taxa (71 core animal/root, 25 Xenarthra/sloth, 31 plant/microbe/invertebrate) under `src/data/seedTaxa/` with kebab-case IDs, optional stratigraphic ranges, and Wikimedia CC attribution metadata.
  - Graft web-only fossil taxa (`homo-denisova`, `homo-floresiensis`, `dimetrodon`, etc.) and maintain legacy underscore ID aliases for deep links.
  - Port `src/data/discoveryContent.ts` (6 journeys / 42 stops, 14 evolutionary leaps, 12 Who's Closer challenges).
- [x] **1.2 Pure Taxonomy Engine & Extinction Invariants (`WS-2`)**
  - Port `src/domain/extinctionInference.ts` and `src/domain/taxonomyDatabase.ts`: 220+ known extinct clades/genera, living-fossil/relatives text guards, 2-pass `absorbTaxa` aliasing/re-parenting, 3-pass upward/downward extinction propagation (skipping `luca`), 6-key extant-first search ranking, `getAncestryToLuca`, and `computeMrcaComparison`.
  - Port all taxonomy invariants from `TaxonomyDatabaseTest.kt` into `tests/taxonomyDatabase.test.ts` (`node:test`).
- [x] **1.3 13-Host Scientific API Gateway & Online Repository (`WS-3`)**
  - Expand `src/services/scientificApiClient.ts` to the 13-host allowlist (9 JSON API + 4 media CDN hosts), browser-safe CORS (`origin=*`, no custom `User-Agent`), timeouts, and bounded provenance logging.
  - Implement `src/services/onlineTaxonomyService.ts` (4-way concurrent iNaturalist + GBIF search, parallel Wikipedia REST summary hydration, `buildAncestryPathToLuca`, sibling/descendant fetch, non-representative diagram filter, per-photo CC license filtering).
  - Update `src/services/thumbnailService.ts` for attribution propagation and `images.unsplash.com` rejection.
- [x] **1.4 Mobile-First Design System & Core Explore UI (`WS-4`)**
  - Port bio-emerald/cyan/amber dark & light palettes into `src/styles/mobileTheme.css` with accessible distinct light-mode container tokens and `>= 48px` touch targets.
  - Build `DomainBadge`, `ExtinctionBadge`, `SpeciesImage` (offline CC0 SVG fallback, `CLS = 0`, visible attribution), `BottomModeDock`, `ExploreStage` (`SpeciesSpotlightCard` + `SpatialCrossroadsView` + `ActiveJourneyBanner`), and `LineageCladogramSheet`.
- [x] **1.5 Discovery Modes, Overlay Sheets & URL-State Codec (`WS-5`)**
  - Implement `JourneysScreen` (6 tours, 14 leaps, canonical sister-clade splits), `WhosCloserGameScreen`, `FieldGuideScreen` (mastery progress, 6-domain filter cards, collection tabs, desktop `>= 900px` Rank Matrix lens), `MrcaCompareModal` (+ OTOL v3 verification), `SearchOverlaySheet`, `PaleoMapSheet` (GPlates + PBDB + 4,200→0 Ma scrubber), and `AboutProvenanceSheet`.
  - Upgrade `src/domain/urlState.ts` to implement `PwaRouteState` + `resolveBackAction`.
- [x] **1.6 Seam Integration & Full Verification (Milestone 2)**
  - Implement `src/state/useCladeExplorerController.ts`, rewire `src/App.tsx`, update `index.html` CSP to the 13-host policy, remove superseded legacy stage components, update `tests/seedIntegrity.test.ts` & `tests/reactRender.test.ts` (including `ExtinctionBadge` visibility assertions), and pass `npm run verify`.

---

## Phase 2: Installable PWA & Touch Ergonomics

- [x] **2.1 Web App Manifest & Icons**
  - Add `public/manifest.webmanifest` (`display: "standalone"`, maskable icons, theme colors, start URL).
  - Add `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />` and safe-area inset handling across notched devices.
- [x] **2.2 Offline Service Worker**
  - Implement a lightweight Service Worker (Workbox / `vite-plugin-pwa` or minimal hand-rolled `sw.js`) providing offline app-shell caching and bounded stale-while-revalidate caching for scientific API responses and CC-licensed thumbnails.
- [x] **2.3 Automated PWA & Accessibility Checks**
  - Run headless browser Lighthouse PWA and accessibility audits: installable, offline reload works, zero console/CSP errors, `>= 48px` tap targets, and contrast checks in both light and dark modes.

---

## Phase 3: Public-Readiness, Legal Disclaimers, CI & History Scrub

- [x] **3.1 License, Legal Disclaimers & Attribution Audit**
  - Add root `LICENSE` (`MIT`).
  - Polish `README.md` (overview, screenshot, live link, dev commands, attributions, educational/no-warranty/wildlife-safety disclaimer, zero-tracking privacy note).
  - Confirm `AboutProvenanceSheet` surfaces the same disclaimers, privacy disclosure, MIT license, and live provenance ledger in-app.
- [x] **3.2 CI Verification & Dependabot**
  - Add `.github/workflows/ci.yml` running `npm ci && npm run verify` with required status check name `test-and-syntax`.
  - Add `.github/dependabot.yml` for grouped npm updates.
- [x] **3.3 Full Git-History Scrub & Secret Scan**
  - Back up the repo, rewrite history with `git filter-repo` to purge legacy infra identifiers, local paths, and parent-directory links, and verify `gitleaks detect --source . -v` plus history grep return zero matches.

---

## Phase 4: Static CDN Deployment & Live Edge Verification

- [x] **4.1 Provider-Neutral Deploy Workflow**
  - Add `.github/workflows/deploy.yml` deploying `dist/` via keyless GitHub Actions OIDC and repository secrets (immutable caching on `assets/**`; `max-age=0, must-revalidate` and invalidation on `index.html`, `sw.js`, and `manifest.webmanifest`).
- [x] **4.2 Live Edge & Browser Verification (`https://clade.kosterman.com`)**
  - Confirm `HTTP/2 200` with matching 13-host CSP, `worker-src 'self' blob:`, `manifest-src 'self'`, HSTS, and zero CSP violations or console errors in a real browser.

---

## Phase 5: Device Sign-Off, Public Release & Native App Archival

- [x] **5.1 Physical Device Verification**
  - Verify install, offline mode, back-gesture navigation, and deep-link sharing on Android Chrome and iOS Safari.
- [x] **5.2 Flip Repository Public & Harden Settings**
  - Flip repository visibility to `PUBLIC` with description, homepage `https://clade.kosterman.com`, and topics; enable Secret Scanning, Push Protection, and branch protection (`test-and-syntax`, strict, linear history, squash merges).
- [x] **5.3 Retire Native Android Companion**
  - Add a banner in the native Android companion app pointing users to `https://clade.kosterman.com`, complete archival and credential cleanup, and update portfolio status notes.
