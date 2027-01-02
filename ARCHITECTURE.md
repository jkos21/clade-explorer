# Clade Explorer — Architecture & Paleontological Domain Specification

> **Purpose:** A local-first, zero-bloat, privacy-respecting browser application and installable PWA for exploring the **Tree of Life**, **phylogenetic lineage slices**, **sister-clade dichotomies**, and **synchronized 2D paleogeographic Earth maps**.
> **Companion Specs:** [`AGENTS.md`](./AGENTS.md) · [`docs/PARITY.md`](./docs/PARITY.md) · [`ROADMAP.md`](./ROADMAP.md)

---

## 1. Current Baseline Architecture (React 19 + TypeScript + Vite 6)

The current `main` branch runs a functional **React 19 + TypeScript + Vite 6** single-page application (~9.5k LOC across `src/` and `tests/`) backed by a pure, DOM-free domain layer and native Node unit tests:

- **Locked `100dvh` 3-Row Shell (`src/App.tsx`):**
  - Top bar with unified **Omni-Search Box** auto-opening the era-grouped **Landmarks Popover** (`popover="auto"`) and morphing into live search results.
  - Scrollable Main Stage with a **3-way view switcher**:
    1. `zoom` — **Lineage Zoom** (`src/components/LineageZoomStage.tsx`): Direct ancestors → Focal taxon & near neighbors → Descendants + MRCA comparator with live **Open Tree of Life v3** verification.
    2. `windows` — **Taxonomic Level Matrix** (`src/components/LevelMatrixStage.tsx`): 5 rank columns filtered by geological period and omni-search query.
    3. `splits` — **Sister-Clade Split Inspector** (`src/components/SisterSplitsStage.tsx`): Side-by-side comparison of major evolutionary dichotomies (*Amniota*, *Sauria*, *Archosauria*, *Dinosauria*).
  - Bottom chronological timeline scrubber (`4,200 Ma` → `0 Ma`) with power-law scaling `(\text{age} / 4200)^{0.35}` synchronized with 11 ICS geological periods and temporal status badges (`● LIVE`, `⏳ PRE`, `† EXT`).
- **Persistent 2D Paleogeography (`src/components/PaleoMap.tsx`, `src/views/paleoOutlines.ts`):**
  - Interactive bottom-right mini-map expanding into a popover atlas with offline recognizable continental coastlines, live GPlates GeoJSON reconstructions, and PBDB `paleolat`/`paleolng` fossil localities.
- **Pure Domain Layer (`src/domain/`):**
  - `geochronology.ts`: Timeline scaling, `PERIOD_BOUNDS`, geological period classification, and per-taxon temporal presentation state.
  - `phylogeny.ts`: Cycle-safe tree traversal (`getAncestorChain`, `computeMrca`, `getAllDescendants`, `getNearNeighbors`) and search helpers with injectable `CladeRegistry`.
  - `urlState.ts`: Pure query-parameter parser/serializer supporting deep-linking and browser `popstate` Back/Forward history.
- **Offline-First Backbone & Services (`src/data/`, `src/services/`):**
  - `canonicalSplits.ts` (~67 clades, 4 `SisterCladeSplit`s, `SEED_PALEO_LOCALITIES`), `extendedTaxa.ts` (hominins & megafauna), and `taxonSilhouettes.ts` (instant CC0 SVG archetypes, `CLS = 0`).
  - `scientificApiClient.ts`: Allowlist-enforced fetch gateway (currently 9 hosts) recording structured `ProvenanceRecord` entries inspectable in the Security & Provenance Drawer.
  - `thumbnailService.ts`: Batched Wikimedia Commons `pageimages` hydration with `localStorage` TTL caching, PhyloPic v2 fallback, and offline SVG silhouettes.
- **Verification (`tests/*.test.ts`):**
  - Native `node:test` + `node:assert/strict` executed via `node --experimental-strip-types`.
  - `npm run verify` runs `tsc --noEmit && npm test && vite build --logLevel warn`.

---

## 2. Target Mobile-First PWA Architecture (Phase 1–2 Convergence)

Phase 1–2 evolves the baseline above into a unified mobile-first PWA treating the native Android companion app (`v8.0.2`) as the UX, dataset, and taxonomy source of truth while keeping every web-only scientific strength. Detailed screen-by-screen mappings live in [`docs/PARITY.md`](./docs/PARITY.md).

### 2.1 Locked Phase 0 Type Contracts
All Phase 1 workstreams code against three pure type-only contract modules (zero runtime values, zero TypeScript `enum`, compatible with Node `--experimental-strip-types`):
- [`src/domain/contracts.ts`](./src/domain/contracts.ts): Converged `TaxonNode`, `DomainId` (7 domains), `TaxonRankId` (26 ranks), `TaxonMediaAttribution`, `AncestryStep`, `MrcaComparisonResult`, `AbsorptionReport`, `AppMode`, discovery models, and `TaxonomyDatabaseContract`.
- [`src/services/contracts.ts`](./src/services/contracts.ts): 13-host allowlist types (`ScientificApiHost` [9] + `ScientificMediaHost` [4]), `ScientificProvenanceEntry`, `ScientificApiClientContract`, and `OnlineTaxonomyRepositoryContract`.
- [`src/domain/routeContracts.ts`](./src/domain/routeContracts.ts): `OverlaySheetId`, `FieldGuideViewLens`, `PwaUrlQueryParams`, `PwaRouteState`, `BackNavigationAction`, and `UrlStateCodecContract`.

### 2.2 Mobile-First Information Architecture
- **4 Root Modes** switched via a floating bottom command dock (`< 768 px` mobile, compact left rail `≥ 1100 px` desktop):
  1. `explore` — **Explore Stage:** Full-bleed `SpeciesSpotlightCard` (hero photo + attribution, `≥ 48 px` glass action bar, synapomorphy, vital pills, expandable natural history), optional `ActiveJourneyBanner`, and `SpatialCrossroadsView` (`↑` parent, `↓` 2-col daughter clades, `↔` sister carousel, `⏳` LUCA deep time-lapse ribbon).
  2. `journeys` — **Journeys & Leaps:** 6 guided tours (42 stops), 14 major evolutionary leaps, and canonical sister-clade dichotomies.
  3. `game` — **Who's Closer?:** Interactive phylogenetic quiz (12 validated puzzles) with streak tracking and MRCA reveal handoff.
  4. `field-guide` — **Field Guide:** Discovery mastery progress, 6-domain filter cards, collection tabs (`Discovered`, `Bookmarked`, `Milestones`, `All Taxa`), and a secondary **Rank Matrix** lens on tablet/desktop (`≥ 900 px`).
- **5 URL-Synced Overlay Sheets** (popped in deterministic back-gesture priority order):
  - `?sheet=search` — Unified typeahead + domain/extinction/bookmark filters + full sortable results dialog.
  - `?sheet=compare&compare=<id>` — Dual-species MRCA comparator with live **Open Tree of Life v3** verification.
  - `?sheet=lineage` — Numbered vertical ancestry cladogram from `luca` to the focal taxon.
  - `?sheet=paleomap` — 2D deep-time paleogeography atlas (GPlates + PBDB) + `4,200 → 0 Ma` timeline scrubber (also dockable beside `ExploreStage` on wide desktop).
  - `?sheet=about` — Live `ProvenanceRecord` audit log, MIT license, educational/no-warranty/wildlife-safety disclaimers, per-source attributions, and zero-tracking privacy disclosure.

### 2.3 Unified Taxonomy Engine & Extinction Invariants
- **127+ Offline Seed Taxa (`src/data/seedTaxa/`):** Mobile's 127 kebab-case records (71 core animal/root + 25 Xenarthra/sloth + 31 plant/microbe/invertebrate) plus web-only fossil additions (`homo-denisova`, `homo-floresiensis`, `dimetrodon`, etc.) and legacy underscore ID aliases.
- **Extinction Propagation (`src/domain/extinctionInference.ts`, `src/domain/taxonomyDatabase.ts`):**
  - Single root `luca` (`domain: 'ROOT'`, `isExtinct: true`); every lineage traces cleanly back to `luca` without cycles.
  - Extinct clades (other than `luca`) have zero extant descendants; unflagged online records (e.g., GBIF fossil genera such as *Archaeopteryx*) are normalized via a curated extinct-clade/species catalog, living-fossil-guarded text checks, upward genus/family/subfamily propagation, and downward descendant inheritance.
  - Every UI surface displaying a taxon renders an explicit `ExtinctionBadge`.

### 2.4 Offline-First PWA Layer (Phase 2)
- `public/manifest.webmanifest` (`display: "standalone"`, maskable icons, `viewport-fit=cover` safe-area insets).
- Service Worker serving an offline app shell and bounded stale-while-revalidate caches for scientific API responses and open-licensed thumbnails.

---

## 3. Domain Translation: Intuitive Questions → Scientific Models

| Intuitive Question | Paleontological / Cladistic Term | How Clade Explorer Models It |
| :--- | :--- | :--- |
| **"Trace LUCA down to humans, sloths, or *T. rex*"** | **Ego-Phylogeny & Lineage to Root** | `ExploreStage` crossroads + `LineageCladogramSheet` numbered vertical rail ending at `luca`. |
| **"How are X and Y related?"** | **Most Recent Common Ancestor (MRCA)** | `MrcaCompareModal` computes shared LUCA prefix, divergence point, and diverging branch columns, optionally verified via Open Tree of Life v3. |
| **"Is this organism alive or extinct?"** | **Extinction Status & Clade Inheritance** | Always visible `ExtinctionBadge`, enforced across offline seeds and absorbed online records by `extinctionInference.ts` and `taxonomyDatabase.ts`. |
| **"Was it alive in the Jurassic or already extinct?"** | **Chronostratigraphic Stratum** | `getTaxonTemporalStatus()` classifies taxa as `● LIVE` (extant in interval), `⏳ PRE` (unoriginated), or `† EXT` (already extinct). |
| **"Where in the world did this taxon live?"** | **Paleogeography & Plate Tectonics** | `PaleoMapSheet` pairs GPlates reconstructed coastlines with PBDB `paleolat`/`paleolng` fossil localities. |

---

## 4. Open-Source Scientific APIs & Security Architecture

All external integrations are **free, keyless, read-only HTTPS endpoints** enforced by both Content Security Policy (`connect-src`, `img-src`, `worker-src`, `manifest-src`) and `src/services/scientificApiClient.ts`. Browser calls omit custom `User-Agent` headers and pass `origin=*` on MediaWiki Action API requests.

### 4.1 API Hosts (9)
1. **iNaturalist API v1 (`api.inaturalist.org`)**: Taxon autocomplete, hierarchy/ancestors/children, and CC-licensed observation photos (filtered to `license_code != null` with attribution).
2. **GBIF API v1 (`api.gbif.org`)**: Backbone taxonomy search, autocomplete, taxon details, name matching, and children.
3. **Wikipedia REST & Action API (`en.wikipedia.org`)**: Article summaries and batched `pageimages` thumbnails.
4. **Wikimedia Commons Action API (`commons.wikimedia.org`)**: Fallback media search (`jpeg`/`png`/`webp`) with `extmetadata` license and artist extraction.
5. **Paleobiology Database v1.2 (`paleobiodb.org`)**: Fossil stratigraphic ranges and plate-reconstructed localities (`paleolat`, `paleolng`).
6. **Open Tree of Life v3 (`api.opentreeoflife.org`)**: TNRS name matching and synthetic-tree MRCA verification.
7. **GPlates Web Service (`gws.gplates.org`)**: Reconstructed continental coastline GeoJSON (`MERDITH2021`).
8. **PhyloPic API v2 (`api.phylopic.org`)**: CC0/CC-BY organism silhouettes.
9. **Macrostrat API v2 (`macrostrat.org`)**: ICS chronostratigraphic interval definitions.

### 4.2 Media CDN Hosts (4)
1. `upload.wikimedia.org` — Wikimedia Commons / Wikipedia thumbnails and photos.
2. `images.phylopic.org` — PhyloPic silhouettes.
3. `inaturalist-open-data.s3.amazonaws.com` — Open-licensed (CC0 / CC-BY / CC-BY-SA / CC-BY-NC) iNaturalist photos hosted on AWS Open Data.
4. `static.inaturalist.org` — iNaturalist static CDN fallback for CC-licensed photos.

All third-party photos, summaries, silhouettes, and scientific datasets remain under their respective owners' open licenses (e.g., CC0, CC BY, CC BY-SA, CC BY-NC) with attribution surfaced alongside displayed items and summarized in the in-app **About, Legal & Provenance** sheet.
