# Clade Explorer — Agentic Development Guidelines

## 1. Architectural Invariants

1. **Mobile-First 4-Mode PWA & 5 Overlay Sheets (`src/App.tsx`, `src/state/useCladeExplorerController.ts`)**:
    1. Maintain a clean 4-mode root navigation shell via `BottomModeDock` (floating pill dock on mobile/tablet, compact left rail on desktop `>= 1100px`):
        1. `explore` — **`ExploreStage`** (`SpeciesSpotlightCard` + `SpatialCrossroadsView` 4-section layout: *Immediate Ancestor $\rightarrow$ Diverging Daughter Lineages $\rightarrow$ Sister Lineages $\rightarrow$ Deep Time-Lapse Ribbon*, plus optional `ActiveJourneyBanner` slot).
        1. `journeys` — **`JourneysScreen`** (6 Guided Evolutionary Tours / 42 stops, 14 Major Evolutionary Leaps, and Major Evolutionary Forks from `CANONICAL_SPLITS`).
        1. `game` — **`WhosCloserGameScreen`** (12 interactive MRCA challenges with streak, score, and comparator launch).
        1. `field-guide` — **`FieldGuideScreen`** (discovery mastery progress, 6 non-ROOT domain filter cards with safe `0/0` handling for `PROTIST`, collection tabs, and **Rank Matrix** 5-column lens).
    1. **5 Overlay Sheets & Optional Desktop Inline PaleoMap**:
        1. `SearchOverlaySheet` (debounced 4-way iNaturalist + GBIF + local search, domain/extinct/bookmarked filters, All Results modal).
        1. `MrcaCompareModal` (interactive Organism A vs B MRCA finder + live **Open Tree of Life v3** synthetic MRCA verification).
        1. `LineageCladogramSheet` (full ancestry chain from LUCA to focal taxon).
        1. `PaleoMapSheet` (Natural Earth pseudocylindrical paleogeographic atlas with offline continental outlines, GPlates coastline vectors, PBDB `paleolat`/`paleolng` fossil localities, and `4,200 Ma` $\rightarrow$ `0 Ma` chronological scrubber; also toggleable as an inline desktop `>= 1100px` side panel alongside `ExploreStage`).
        1. `AboutProvenanceSheet` (educational/no-warranty/wildlife-safety disclaimers, privacy notice, MIT & third-party licensing, 14-host allowlist, and live `ScientificProvenanceEntry` ledger with cache reset).
    1. **Locked Viewport Shell (`100dvh`)**: Lock `.app-shell` to `height: 100dvh; max-height: 100dvh; overflow: hidden;` with safe-area insets (`viewport-fit=cover`) so `.app-main-viewport` (`min-height: 0; overflow-y: auto`) scrolls cleanly while `BottomModeDock` stays pinned.
    1. **Left-to-Right Chronological Timeline (`4,200 Ma` $\rightarrow$ `0 Ma`) & Paleogeography Sync**: Keep timeline scrubbing in `PaleoMapSheet` with `4,200 Ma` on the far left (`0`) and `0 Ma` on the far right (`1000`), synchronized with `GeologicalPeriodFilter`, URL `?age=`/`?period=` state (`replaceState`), and `toCladeTemporalShape`.
    1. **Open-License Taxon Media (`SpeciesImage`)**: Every organism card and spotlight renders an immediate offline CC0 SVG silhouette (`CLS = 0`), hydrating open-license imagery (`WikimediaCommons` CC/PD `extmetadata`, `iNaturalist` `license_code != null`, `PhyloPic` CC0/CC-BY, or offline CC0 SVG archetypes from `src/data/taxonSilhouettes.ts`) with visible per-item license/attribution captions and `ExtinctionBadge` status (`Alive (Extant)` vs `Extinct`).
1. **React 19 + TypeScript Stack**:
    1. Use functional React 19 + TypeScript + Vite components (`src/App.tsx`, `src/state/useCladeExplorerController.ts`, `src/components/**`) backed by the pure domain layer (`src/domain/`) and scientific services (`src/services/`). Import `type { ReactElement, ReactNode } from 'react'` (never global `JSX.Element`). Keep `.tsx` files free of `.css` imports (only `src/main.tsx` imports `./styles/mobileTheme.css`).
    1. **Preserve Active Input Focus & Pointer Capture**: Keep `<input type="range">` and `<input type="search">` mounted across renders so slider pointer capture and text focus are never interrupted during `onChange` events.
    1. **Pure Domain Layer (`src/domain/`)**: Keep `taxonomyDatabase.ts`, `extinctionInference.ts`, `urlState.ts`, `geochronology.ts`, and `phylogeny.ts` free of DOM, `window`, `localStorage`, and network access—pass context explicitly.
    1. **Tests (`tests/*.test.ts`)**: Use `node:test` + `node:assert/strict`, runnable via `node --experimental-strip-types`. Keep pure helper logic in `.ts` modules and use `React.createElement` + `renderToStaticMarkup` (`react-dom/server`) with an in-process `.tsx` loader in `tests/reactRender.test.ts`. Build fixture trees with `tests/fixtures.ts` (`makeNode`, `makeRegistry`) rather than mutating `SEED_TAXA` or `CANONICAL_CLADES`.
1. **Offline-First Curated Backbone**:
    1. `src/data/seedTaxa/` (127 mobile seed taxa + grafted web fossil additions), `src/data/discoveryContent.ts`, and `src/data/canonicalSplits.ts` must always render immediately with zero network dependency. Live external API calls enrich and expand nodes on demand into the bounded absorbed-taxa cache (`MAX_ABSORBED_TAXA_CACHE = 200`).
    1. **Bundled Seed Media Precedence & Taxonomic Match Guards**: In `hydrateAbsorbedCache` and `absorbTaxa`, curated same-origin `/images/taxa/*` seed assets (plus `objectPosition` / `heroObjectPosition`) must never be overwritten by stale `localStorage` entries, and non-bundled Wikimedia URLs must normalize through `normalizeWikimediaImageUrl`. Reject `FUZZY`/`NONE` GBIF matches and cross-kingdom mismatches during live enrichment.
1. **Service Worker Auto-Reload Safety (`src/services/registerServiceWorker.ts`, `src/services/serviceWorkerPolicy.ts`)**:
    1. Because `public/sw.js` serves navigation HTML network-first, never query `navigator.serviceWorker.controller`'s build ID eagerly on `.register()` resolution (during upgrades the old controller reports `OLD_BUILD_ID` against new HTML and triggers an infinite reload loop).
    1. Gate `controllerchange` build-ID queries on `hasObservedWorkerUpdate` and route every automatic reload through `shouldAutoReloadForBuildChange` (one-shot `sessionStorage` guard per `incomingBuildId` + `SW_AUTO_RELOAD_COOLDOWN_MS = 15_000`).

## 2. Security, Privacy & Observability Guardrails

1. **Allowlisted Scientific Endpoints Only (14 HTTPS Hosts)**: Every external `fetch` call must route through `auditedScientificFetch` in `src/services/scientificApiClient.ts` (never sending custom `User-Agent` headers, always adding `origin=*` on MediaWiki calls), enforcing `ALLOWED_SCIENTIFIC_HOSTS`:
    1. **9 API Hosts**: `api.inaturalist.org`, `api.gbif.org`, `en.wikipedia.org`, `commons.wikimedia.org`, `paleobiodb.org`, `api.opentreeoflife.org`, `gws.gplates.org`, `api.phylopic.org`, `macrostrat.org`
    1. **5 Media CDN Hosts**: `upload.wikimedia.org`, `thumb.wikimedia.org`, `images.phylopic.org`, `inaturalist-open-data.s3.amazonaws.com`, `static.inaturalist.org`
1. **Zero Cookies or Third-Party Scripts**: Zero cookies, zero third-party analytics/tracking scripts. Never add third-party analytics, external font CDNs, tracking pixels, cookies, accounts, AI calls, or unverified third-party scripts to `index.html` or `package.json` (only cookieless, per-page-load deduplicated first-party `/_feature/*` mode pings via `src/services/featurePing.ts` are permitted).
1. **Full Provenance & Troubleshooting Log**: Every API response or cached fallback must emit a structured `ScientificProvenanceEntry` inspectable in `AboutProvenanceSheet` (`?sheet=about`).

## 3. Terminal & Build Hygiene

1. **Type Safety First**: Run `npm run verify` (typecheck + `node:test` suite + Vite build, terse on success) before marking any task complete. Use `npm run test:spec` for per-test detail when something fails.
1. **Atomic Tool Execution**: Execute shell commands and MCP Git tools as single atomic steps rather than chained shell pipelines.
1. **HTTPS Git Remotes**: Always use HTTPS URLs (`https://github.com/<owner>/<repo>.git`) rather than SSH (`git@github.com:...`) for GitHub remotes so non-interactive `git push` / `gh` commands never hang on SSH key passphrase prompts.
1. **Git Worktree & PR Merge Hygiene**: Place isolated feature worktrees in `.worktrees/<feature>` (with symlinked `node_modules`). Before pushing or merging a PR when `main` has advanced in parallel, reconcile with `origin/main`, verify with `npm run verify`, and run `gh pr merge <num> --merge` without `--delete-branch` while the worktree is checked out.
1. **Multi-Item Refactor Cadence**: When tasked with multiple refactoring items or improvements, isolate work on a dedicated branch/worktree, create atomic commits between each logical item, verify each step with `npm run verify`, and reconcile to `main` via a single merge commit before pushing.
1. **Unified Agent Configuration Root (`.agent/`)**: Place all agent rules in `.agent/rules/`, skills in `.agent/skills/`, and workflows in `.agent/workflows/`. Never create or maintain a separate `.agents/` directory.
