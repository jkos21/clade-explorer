# Clade Explorer — Agentic Development Guidelines

## 1. Architectural Invariants

1. **Focused Main Stage with 4-Way View Toggle**:
    1. Maintain a single, uncluttered **Main Stage** controlled by a 4-way mode switcher in the top context bar:
        1. `windows` — **Taxonomic Rank Windows** (Miller/Bento columns: *Superfamily $\rightarrow$ Family $\rightarrow$ Subfamily $\rightarrow$ Genus $\rightarrow$ Species*)
        1. `tree` — **Clade Slice Ego-Tree** (collapsible parent $\rightarrow$ focal clade $\rightarrow$ child/sister lineages with **Synapomorphy Innovation Badges** on branches)
        1. `splits` — **Sister-Clade Split Inspector** (side-by-side comparison of major dichotomies such as *Synapsida vs. Sauropsida* and *Archosauria vs. Lepidosauria*)
        1. `map` — **2D Paleogeographic Atlas** (flat equirectangular 2D map rendering reconstructed continents via GPlates GeoJSON + offline continental outlines + PBDB `paleolat`/`paleolng` fossil localities)
    1. Keep the **Lineage Breadcrumb & Filter Bar** pinned at the top and the **Nonlinear $\sqrt{\text{Ma}}$ Chronostratigraphic Scrubber** pinned at the bottom across all 4 views.
1. **Zero-Framework Vanilla TypeScript Stack**:
    1. Follow the proven `phylife` pattern: pure TypeScript + Vite + modular DOM/SVG renderers with zero React/Zustand runtime dependencies.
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
