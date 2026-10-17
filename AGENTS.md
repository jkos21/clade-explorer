# Clade Explorer — Agentic Development Guidelines

## 1. Architectural Invariants

1. **Focused Main Stage with 3-Way View Toggle & Persistent Paleogeography**:
    1. Maintain a single, uncluttered **Main Stage** controlled by a 3-way mode switcher in the top context bar:
        1. `zoom` — **Lineage Zoom** (3-zone view: *Direct Ancestors $\rightarrow$ Focal Taxon & Near Neighbors $\rightarrow$ Descendants* with **MRCA Common Ancestor Finder**)
        1. `windows` — **Taxonomic Level Matrix** (5 rank columns from *Root/Domain/Kingdom* to *Genus/Species*)
        1. `splits` — **Sister-Clade Split Inspector** (side-by-side comparison of major dichotomies such as *Synapsida vs. Sauropsida* and *Archosauria vs. Lepidosauria*)
    1. **Persistent 2D Paleogeography Mini-Map & Popover Atlas**: The 2D geography exists in the bottom-right corner of the content panel as an interactive, real-time mini-map syncing with the timeline. Expanding it opens a high-fidelity 2D Paleogeographic Atlas popover (`popover="auto"`) with offline recognizable continental coastlines, GPlates GeoJSON reconstructions, and PBDB `paleolat`/`paleolng` fossil localities.
    1. **3-Row Locked Viewport Shell (`100dvh`)**: Lock `.app-shell` to `height: 100dvh; max-height: 100dvh; overflow: hidden; grid-template-rows: auto minmax(0, 1fr) auto;` so `.top-bar` and `.timeline-bar` stay permanently pinned while only `.main-stage` (`min-height: 0; overflow-y: auto`) scrolls.
    1. **Single Top Bar with Unified Omni-Search & Landmarks Popover**: Never add a separate filter bar or permanent preset ribbon row. Keep search in the top header's **Omni-Search Box**, which auto-opens the era-grouped **Landmarks Popover** (`popover="auto"`) on focus/click and morphs in place into live search results when typing.
    1. **Left-to-Right Chronological Timeline (`4,200 Ma` $\rightarrow$ `0 Ma`) & Period Sync**: Keep all time controls in the bottom `.timeline-bar` with `4,200 Ma` (Origin of Life) on the far left (`0`) and `0 Ma` (Modern Present) on the far right (`1000`). Synchronize the timeline scrubber, the **Geological Period selector**, and period-aware dimming (`.out-of-period`) inside the Landmarks Popover.
    1. **Context-Aware Temporal Taxon Thumbnails**: Every species, genus, family, and clade tile (plus the focal hero card and sister-clade split cards) must render an open-license thumbnail (`WikimediaCommons` CC/PD $\rightarrow$ `PhyloPic` CC0/CC-BY $\rightarrow$ offline CC0 SVG silhouette from `src/data/taxonSilhouettes.ts`) styled according to its stratigraphic status in the active period or scrubbed timestamp:
        1. `temporal-extant` (`● LIVE`): Full color when the taxon existed during the active period/time (`earlyAgeMa > periodEndMa && lateAgeMa < periodStartMa`).
        1. `temporal-unoriginated` (`⏳ PRE`): Grayscale with dashed border when the taxon had not yet evolved at that period/time (`periodEndMa >= earlyAgeMa`).
        1. `temporal-extinct` (`† EXT`): Crimson red tint when the taxon was already extinct by that period/time (`periodStartMa <= lateAgeMa`).
1. **React + TypeScript Stack**:
    1. Use functional React + TypeScript + Vite components (`src/App.tsx` and modular view components in `src/components/`) backed by the pure domain layer (`src/domain/`) and scientific services (`src/services/`).
    1. **Preserve Active Input Focus & Pointer Capture**: Keep `<input type="range">` and `<input type="text">` mounted across renders so slider pointer capture and text focus are never interrupted during `onChange` events.
    1. **Surgical Thumbnail Hydration (`CLS = 0`) & Popover CSS**: Render offline SVG silhouettes immediately with explicit `width`/`height` and `aspect-ratio: 1 / 1` (`fetchPriority="high"` with `loading="eager"` only on the focal hero card; `loading="lazy" decoding="async"` without `fetchPriority` on tiles). Hydrate visible tiles via `IntersectionObserver` + batched MediaWiki `pageimages` queries (`fetchWikimediaBatchThumbnails`) after off-DOM `new Image()` preloading. Always style popovers with forgiving `:is(:popover-open, .\:popover-open)` selectors.
    1. **Pure Domain Layer (`src/domain/`)**: Keep timeline math, period bounds, temporal status (`geochronology.ts`) and tree traversal/search (`phylogeny.ts`) free of DOM, network, and global `state` access—pass context explicitly. `src/App.tsx` wires React state to modular view components.
    1. **Tests (`tests/*.test.ts`)**: Use `node:test` + `node:assert/strict`, runnable via `node --experimental-strip-types`. Because Node's native type stripper does not transform `.tsx` JSX syntax, keep pure helper logic in `.ts` modules and use `React.createElement` + `renderToStaticMarkup` (`react-dom/server`) in `tests/*.test.ts`. Build fixture trees with `tests/fixtures.ts` (`makeNode`, `makeRegistry`) rather than mutating `CANONICAL_CLADES`.
1. **Offline-First Curated Backbone**:
    1. `src/data/canonicalSplits.ts` must always render immediately with zero network dependency. Live external API calls enrich and expand nodes on demand.

## 2. Security, Privacy & Observability Guardrails

1. **Allowlisted Scientific Endpoints Only**: Every external `fetch` call must route through `src/services/scientificApiClient.ts`, which enforces `ALLOWED_SCIENTIFIC_HOSTS` (`paleobiodb.org`, `api.opentreeoflife.org`, `gws.gplates.org`, `api.phylopic.org`, `images.phylopic.org`, `macrostrat.org`, `api.gbif.org`, `en.wikipedia.org`, `upload.wikimedia.org`).
1. **Zero Telemetry or Third-Party Scripts**: Never add analytics, external font CDNs, tracking pixels, or unverified third-party scripts to `index.html` or `package.json`.
1. **Full Provenance & Troubleshooting Log**: Every API response or cached fallback must emit a structured `ProvenanceRecord` inspectable in the in-app **Security & Provenance Drawer**.

## 3. Terminal & Build Hygiene

1. **Type Safety First**: Run `npm run verify` (typecheck + `node:test` suite + Vite build, terse on success) before marking any task complete. Use `npm run test:spec` for per-test detail when something fails.
1. **Atomic Tool Execution**: Execute shell commands and MCP Git tools as single atomic steps rather than chained shell pipelines.
1. **HTTPS Git Remotes**: Always use HTTPS URLs (`https://github.com/<owner>/<repo>.git`) rather than SSH (`git@github.com:...`) for GitHub remotes so non-interactive `git push` / `gh` commands never hang on SSH key passphrase prompts.
1. **Git Worktree & PR Merge Hygiene**: Place isolated feature worktrees in `.worktrees/<feature>` (with symlinked `node_modules`). Before pushing or merging a PR when `main` has advanced in parallel, reconcile with `origin/main`, verify with `npm run verify`, and run `gh pr merge <num> --merge` without `--delete-branch` while the worktree is checked out.
1. **Multi-Item Refactor Cadence**: When tasked with multiple refactoring items or improvements, isolate work on a dedicated branch/worktree, create atomic commits between each logical item, verify each step with `npm run verify`, and reconcile to `main` via a single merge commit before pushing.
1. **Unified Agent Configuration Root (`.agent/`)**: Place all agent rules in `.agent/rules/`, skills in `.agent/skills/`, and workflows in `.agent/workflows/`. Never create or maintain a separate `.agents/` directory.
