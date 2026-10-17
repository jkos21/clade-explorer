# Clade Explorer — Agentic Development Guidelines

## 1. Architectural Invariants

1. **Focused Main Stage with 4-Way View Toggle**:
    1. Maintain a single, uncluttered **Main Stage** controlled by a 4-way mode switcher in the top context bar:
        1. `zoom` — **Lineage Zoom** (3-zone view: *Direct Ancestors $\rightarrow$ Focal Taxon & Near Neighbors $\rightarrow$ Descendants* with **MRCA Common Ancestor Finder**)
        1. `windows` — **Taxonomic Level Matrix** (5 rank columns from *Root/Domain/Kingdom* to *Genus/Species*)
        1. `map` — **2D Paleogeographic Atlas** (flat equirectangular 2D map rendering reconstructed continents via GPlates GeoJSON + offline continental outlines + PBDB `paleolat`/`paleolng` fossil localities)
        1. `splits` — **Sister-Clade Split Inspector** (side-by-side comparison of major dichotomies such as *Synapsida vs. Sauropsida* and *Archosauria vs. Lepidosauria*)
    1. **3-Row Locked Viewport Shell (`100dvh`)**: Lock `.app-shell` to `height: 100dvh; max-height: 100dvh; overflow: hidden; grid-template-rows: auto minmax(0, 1fr) auto;` so `.top-bar` and `.timeline-bar` stay permanently pinned while only `.main-stage` (`min-height: 0; overflow-y: auto`) scrolls.
    1. **Single Top Bar with Unified Omni-Search & Landmarks Popover**: Never add a separate filter bar or permanent preset ribbon row. Keep search in the top header's **Omni-Search Box**, which auto-opens the era-grouped **Landmarks Popover** (`popover="auto"`) on focus/click and morphs in place into live search results when typing.
    1. **Left-to-Right Chronological Timeline (`4,200 Ma` $\rightarrow$ `0 Ma`) & Period Sync**: Keep all time controls in the bottom `.timeline-bar` with `4,200 Ma` (Origin of Life) on the far left (`0`) and `0 Ma` (Modern Present) on the far right (`1000`). Synchronize the timeline scrubber, the **Geological Period selector**, and period-aware dimming (`.out-of-period`) inside the Landmarks Popover.
1. **Zero-Framework Vanilla TypeScript Stack**:
    1. Follow the proven `phylife` pattern: pure TypeScript + Vite + modular DOM/SVG renderers with zero React/Zustand runtime dependencies.
    1. **Preserve Active Input DOM Nodes**: Never overwrite the DOM container of an actively focused `<input type="range">` or `<input type="text">` during `input` events; update target panels in place so slider pointer capture and text focus are never interrupted.
    1. Node verification scripts in `scripts/` must be directly runnable via `node --experimental-strip-types`.
1. **Offline-First Curated Backbone**:
    1. `src/data/canonicalSplits.ts` must always render immediately with zero network dependency. Live external API calls enrich and expand nodes on demand.

## 2. Security, Privacy & Observability Guardrails

1. **Allowlisted Scientific Endpoints Only**: Every external `fetch` call must route through `src/services/scientificApiClient.ts`, which enforces `ALLOWED_SCIENTIFIC_HOSTS` (`paleobiodb.org`, `api.opentreeoflife.org`, `gws.gplates.org`, `api.phylopic.org`, `images.phylopic.org`, `macrostrat.org`, `api.gbif.org`, `en.wikipedia.org`, `upload.wikimedia.org`).
1. **Zero Telemetry or Third-Party Scripts**: Never add analytics, external font CDNs, tracking pixels, or unverified third-party scripts to `index.html` or `package.json`.
1. **Full Provenance & Troubleshooting Log**: Every API response or cached fallback must emit a structured `ProvenanceRecord` inspectable in the in-app **Security & Provenance Drawer**.

## 3. Terminal & Build Hygiene

1. **Type Safety First**: Run `npm run typecheck` (`tsc --noEmit`) and `npm test` before marking any task complete.
1. **Atomic Tool Execution**: Execute shell commands and MCP Git tools as single atomic steps rather than chained shell pipelines.
1. **HTTPS Git Remotes**: Always use HTTPS URLs (`https://github.com/<owner>/<repo>.git`) rather than SSH (`git@github.com:...`) for GitHub remotes so non-interactive `git push` / `gh` commands never hang on SSH key passphrase prompts.
