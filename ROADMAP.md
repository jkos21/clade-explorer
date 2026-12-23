# Clade Explorer — Agent Roadmap (Public Launch & Unified PWA Convergence)

> **Visibility Track:** Currently `PRIVATE` $\rightarrow$ Promote to **`PUBLIC`** after Phase 0 & Phase 1 checks.
> **Target Domain:** `https://clade.kosterman.com` via AWS S3 + CloudFront + ACM + Route 53 (`REDACTED_ZONE_ID`).
> **Strategic Vision:** `clade-explorer` and `clade-explorer-mobile` (`jkos21/clade-explorer-mobile`) will **converge into a single installable, responsive PWA** in this repository, serving desktop, Android, and iOS from one codebase.
> **Org Governance:** Follow [`./ROADMAP.md`](./ROADMAP.md) and repo invariants in [`AGENTS.md`](./AGENTS.md).

---

## Agent Mission Brief

When operating in this repository, respect all architectural and scientific API allowlist rules in [`AGENTS.md`](./AGENTS.md) (`npm run verify` must always pass). Execute the phases below in order: clean repo hygiene first, ship `clade.kosterman.com` publicly on AWS, and then drive the unified desktop + mobile PWA merger so `clade-explorer-mobile` can eventually be retired.

---

## Phase 0: Repository & Documentation Hygiene

- [ ] **0.1 Clean Stale Worktrees & Branches**
  - Inspect `.worktrees/taxon-thumbnails` (`git worktree list`); verify whether all changes were already merged into `main`, then prune the leftover worktree (`git worktree remove .worktrees/taxon-thumbnails`) and ensure `.worktrees/` is in `.gitignore`.
- [ ] **0.2 Reconcile `ARCHITECTURE.md` with `AGENTS.md`**
  - Audit [`ARCHITECTURE.md`](./ARCHITECTURE.md) (which still references an older vanilla TypeScript 4-way split layout) and update it to match the current React 19 3-way synchronized UI, deep-linking (`popstate`), interactive SVG cladogram/paleogeography map nodes, and OTOL v3 MRCA verification documented in [`AGENTS.md`](./AGENTS.md).
- [ ] **0.3 Pre-Public Security, License & Asset Audit**
  - Run a full git-history scan (`gitleaks detect --source . -v` and grep for personal emails, local `<local-home>` paths, or account IDs).
  - Add root `LICENSE` (`MIT`) and verify attribution rendering for CC-BY PhyloPic silhouettes and Wikimedia Commons thumbnails.

---

## Phase 1: AWS Hosting, CI/CD & Public Promotion (`clade.kosterman.com`)

- [ ] **1.1 GitHub Actions Verification & Dependabot**
  - Create `.github/workflows/ci.yml` executing `npm ci && npm run verify` (`tsc --noEmit && node --test && vite build`) on every PR and push to `main`.
  - Add `.github/dependabot.yml` for grouped npm updates.
- [ ] **1.2 CloudFront CSP Alignment & OIDC Deploy Workflow**
  - Coordinate with `deployment-config` so the CloudFront Response Headers Policy for `clade.kosterman.com` matches the exact `index.html` Content Security Policy allowlist (Open Tree of Life, Paleobiology Database, GPlates Web Service, Wikimedia/Wikipedia, PhyloPic, and inline/data assets as required—zero analytics or third-party trackers).
  - Create `.github/workflows/deploy.yml` using keyless GitHub Actions OIDC (`aws-actions/configure-aws-credentials@v4`) to sync `dist/` to `s3://<static-site-bucket>/` (immutable cache headers on `assets/**`, `must-revalidate` on `index.html`) and invalidate CloudFront.
- [ ] **1.3 Flip Repository to `PUBLIC`**
  - Polish `README.md` with architecture summary, screenshot, and live `https://clade.kosterman.com` badge.
  - Flip visibility once `clade.kosterman.com` is live and verified:
    ```bash
    gh repo edit jkos21/clade-explorer --visibility public --accept-visibility-change-consequences \
      --description "Interactive phylogenetic Tree of Life and deep-time 2D paleogeography explorer" \
      --homepage "https://clade.kosterman.com"
    ```
  - Enable GitHub Secret Scanning & Push Protection once public.

---

## Phase 2: Installable PWA Foundation & Mobile Ergonomics

- [ ] **2.1 Web App Manifest & Service Worker**
  - Add `public/manifest.webmanifest` (`display: "standalone"`, adaptive icons, theme colors, `viewport-fit=cover` safe-area insets for notched phones/tablets).
  - Implement a lightweight Service Worker (e.g., `vite-plugin-pwa` / Workbox) providing:
    - Instant offline app-shell loading.
    - Stale-while-revalidate IndexedDB/CacheStorage caching for deterministic taxonomy/OTOL/PBDB responses and GPlates coastlines so revisited clades work offline.
- [ ] **2.2 Touch-First Responsive Layout**
  - Adapt the 3-way desktop split into a fluid mobile/tablet bottom-sheet or tabbed pane layout (Cladogram $\leftrightarrow$ Deep-Time Map $\leftrightarrow$ Lineage/Taxon Detail) with 48px+ touch targets, pinch-to-zoom SVG/canvas pan gestures, and top status-bar safe-area padding.

---

## Phase 3: Feature Convergence with `clade-explorer-mobile`

Port the highest-value mobile features and taxonomy logic from `clade-explorer-mobile` (`v8.0.2`) into this unified web codebase:

- [ ] **3.1 Cross-Repo Parity Audit**
  - Review the parity spec produced in `clade-explorer-mobile` Phase 2 (or inspect `clade-explorer-mobile/app/src/main/` directly).
- [ ] **3.2 Taxonomy & Extinction Propagation Enhancements**
  - Ensure fossil/extinct status inference and upward/downward lineage propagation (e.g., *Archaeopteryx* and stem-group fossil lineages fixed in mobile `v8.0.2`) are unified and covered by `tests/*.test.ts`.
- [ ] **3.3 Rich Taxon Media & Dual-Taxon MRCA Comparison UX**
  - Integrate mobile's streamlined two-species MRCA ("How are X and Y related?") flow and iNaturalist / GBIF / Wikipedia summary & wildlife photo cards (updating CSP allowlist strictly if iNaturalist/GBIF read-only endpoints are added).
- [ ] **3.4 Android & iOS Device Verification $\rightarrow$ Retire Native Repo**
  - Verify installable PWA performance, offline caching, back-gesture navigation, and deep-link sharing on Google Pixel (Android Chrome) and iOS/iPadOS Safari.
  - Once parity is signed off, trigger archival of `jkos21/clade-explorer-mobile`.
