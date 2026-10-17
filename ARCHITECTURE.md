# Clade Explorer — Architecture & Paleontological Domain Specification

> **Purpose**: A local-first, zero-bloat, privacy-respecting browser application for exploring **phylogenetic tree slices**, **taxonomic rank windows**, **sister-clade dichotomies**, and **synchronized 2D paleogeographic Earth maps**. Engineered for rapid agentic development in Antigravity on macOS (MacBook Pro M4 Pro).

---

## 1. Confirmed Architectural Decisions

1. **Focused Main Stage with 4-Way View Toggle**:
   * **Single Top Bar with Unified Omni-Search & Landmarks Popover**:
     * Header hosts the active taxon's full evolutionary breadcrumb (*Amniota $\rightarrow$ Sauropsida $\rightarrow$ Archosauria $\rightarrow$ Dinosauria $\rightarrow$ Theropoda $\rightarrow$ Coelurosauria $\rightarrow$ Tyrannosauroidea $\rightarrow$ Tyrannosauridae $\rightarrow$ Tyrannosaurus rex*), active view toggles, provenance indicator, and the **Omni-Search Box**.
     * Focus/click opens the era-grouped **Landmarks Popover** (`popover="auto"`) displaying ~28 curated Earth history milestone presets; typing morphs the popover in place into live vernacular/scientific search results with direct PBDB external lookup fallback.
   * **4-Way Main Stage Switcher** (one focused canvas at a time, switching instantaneously with preserved selection and temporal state):
     1. `zoom` — **Lineage Zoom**: 3-zone vertical ego-phylogeny view:
        * *Direct Ancestors*: Root-first lineage tracing back to LUCA ($4,200\text{ Ma}$) with geological period tags and divergence ages.
        * *Focal Taxon Hero Card & Near Neighbors*: High-resolution focal card (CC/Wiki photo, PhyloPic silhouette, or CC0 SVG archetype) flanked by immediate sister taxa, aunts, and cousin lineages. Includes an interactive **MRCA (Most Recent Common Ancestor) Comparator** against any comparative lineage.
        * *Descendants*: Bounded tree of immediate and deeper child clades with synapomorphy badges.
     2. `windows` — **Taxonomic Level Matrix**: Synchronized rank columns across taxonomic levels (*Root/Domain/Kingdom $\rightarrow$ Phylum/Class $\rightarrow$ Clade/Order $\rightarrow$ Family/Subfamily $\rightarrow$ Genus/Species*), with live filtering by geological period and omni-search query.
     3. `map` — **2D Paleogeographic Atlas**: Flat equirectangular paleogeographic map synced to the active taxon's age in Millions of Years Ago ($\text{Ma}$) or scrubbed timestamp, rendering continental configurations (**Laramidia**, **Appalachia**, **Western Interior Seaway**, **Pangaea**, **Gondwana**) with live [GPlates Web Service](https://www.gplates.org/) GeoJSON coastline overlays, offline continental outlines, and [Paleobiology Database (PBDB)](https://paleobiodb.org/data1.2/) plate-reconstructed fossil localities (`paleolat`, `paleolng`).
     4. `splits` — **Sister-Clade Split Inspector**: Side-by-side comparison cards inspecting major evolutionary dichotomies (**Synapsida vs. Sauropsida**, **Archosauria vs. Lepidosauria**, **Pseudosuchia vs. Avemetatarsalia**, **Saurischia vs. Ornithischia**), with diagnostic synapomorphies, divergence dates, and living descendants.
   * **Persistent Bottom Bar — Chronological Timeline Scrubber ($4,200\text{ Ma} \rightarrow 0\text{ Ma}$)**:
     * Left-to-right chronological timeline with $4,200\text{ Ma}$ (Origin of Life / LUCA) on the far left (`0`) and $0\text{ Ma}$ (Modern Present) on the far right (`1000`).
     * Power-law scaling $(\text{age} / 4200)^{0.35}$ expanding Phanerozoic resolution ($541\text{–}0\text{ Ma}$) while providing smooth access across deep Precambrian time ($4,200\text{–}541\text{ Ma}$).
     * Synchronized with the **Geological Period Selector** (11 standard ICS intervals) and temporal status indicators (`● LIVE`, `⏳ PRE`, `† EXT`).

2. **Modular Layered Architecture & Zero-Bloat Stack**:
   * **Zero-Framework Vanilla TypeScript + Vite Stack**: Pure TypeScript + DOM/SVG renderers with zero React/Zustand runtime dependencies. Sub-second bundle builds and typechecks.
   * **Pure Domain Layer (`src/domain/`)**:
     * `geochronology.ts`: Pure timeline scaling functions (`ageMaToSlider`, `sliderToAgeMa`), `PERIOD_BOUNDS`, period classification (`ageMaToGeologicalPeriod`, `getCladeGeologicalPeriod`), and temporal presentation status (`getTaxonTemporalStatus`).
     * `phylogeny.ts`: Pure tree traversal (`getAncestorChain`, `computeMrca`, `getAllDescendants`, `getNearNeighbors`) and search filters (`matchesSearchQuery`, `matchesTimeAndQueryFilters`) with an injectable `CladeRegistry` for isolated unit testing.
   * **Curated Offline Backbone (`src/data/`)**:
     * `canonicalSplits.ts`: Rooted cladogram connecting LUCA to landmark clades and fossil localities.
     * `extendedTaxa.ts`: Hominin relatives (Denisovans, Neanderthals, *Homo floresiensis*), megafauna, and extinct icons.
     * `taxonSilhouettes.ts`: Offline CC0 SVG archetypes providing instant zero-latency visual representation (`CLS = 0`).
   * **Scientific Services & Provenance (`src/services/`)**:
     * `scientificApiClient.ts`: Single allowlist-enforced network gateway (`auditedScientificFetch`) connecting PBDB, GPlates, OToL, PhyloPic, Macrostrat, and GBIF.
     * `thumbnailService.ts`: Batched Wikimedia Commons MediaWiki `pageimages` resolver with `localStorage` cache, PhyloPic silhouette fallbacks, and off-DOM preloading.
   * **Modular View Layer (`src/views/`)**: Dedicated rendering modules for Lineage Zoom, Taxonomic Level Matrix, Paleogeographic Atlas, Sister Splits, and Landmarks Popover.
   * **Automated Test Suite (`tests/`)**: 100% native `node:test` + `node:assert/strict` runnable via `npm test` or `npm run verify` (`tsc --noEmit && npm test && vite build`).

---

## 2. Domain Translation: Intuitive Questions $\rightarrow$ Scientific Models

| Intuitive Question | Paleontological / Cladistic Term | How Clade Explorer Models It |
| :--- | :--- | :--- |
| **"Trace LUCA down to T. rex or humans, see sister taxa and cousins"** | **Ego-Phylogeny, Sister Clades, & Most Recent Common Ancestor (MRCA)** | Rendered in **`zoom` (Lineage Zoom)** with a 3-zone layout: root-first direct ancestors, focal taxon flanked by sister and cousin lineages, descendants, and live MRCA calculation. |
| **"Browse families, genera, and species level by level in a given period"** | **Taxonomic Rank Hierarchy & Crown/Stem Membership** (*Root/Domain $\rightarrow$ Phylum/Class $\rightarrow$ Clade/Order $\rightarrow$ Family $\rightarrow$ Genus/Species*) | Synchronized columns in **`windows` (Taxonomic Level Matrix)** filtered by active geological period and omni-search text. |
| **"Major forks like mammals vs. reptiles, archosaurs vs. lepidosaurs"** | **Sister-Clade Dichotomies & Synapomorphies** (shared derived traits) | Side-by-side comparison cards in **`splits` (Sister-Clade Splits)** detailing divergence ages, geological context, diagnostic traits, and extant survivors. |
| **"Where in the world did this taxon live? What did continents look like?"** | **Paleogeography, Continental Drift & Fossil Occurrences** | Rendered in **`map` (2D Paleogeographic Atlas)**: GPlates reconstructed coastlines at the taxon's age + PBDB fossil localities with modern and paleocoordinates. |
| **"Was this taxon alive during the Jurassic, or already extinct?"** | **Chronostratigraphic Stratum & Temporal Presentation State** | Evaluated via `getTaxonTemporalStatus()`: `● LIVE` (extant in period/age), `⏳ PRE` (unoriginated), or `† EXT` (extinct). |

---

## 3. Canonical Evolutionary Forks (Built-In Landmarks)

1. **The Amniote Split (~312 Ma, Late Carboniferous)**:
   * **Synapsida ("Mammal-Line Amniotes")**: Single lower temporal fenestra and early heterodont teeth; progresses from basal pelycosaurs (*Dimetrodon*) $\rightarrow$ **Therapsida** (*Gorgonopsia*, *Dicynodontia*, *Cynodontia*) $\rightarrow$ **Mammalia**.
   * **Sauropsida ("Reptile & Bird-Line Amniotes")**: Sibling lineage to Synapsida; characterized by uricotelism and the **Diapsid** two-fenestra skull condition in crown reptiles.
2. **The Crown Reptile / Sauria Split (~260 Ma, Late Permian)**:
   * **Archosauria ("Ruling Reptiles")**: Antorbital and mandibular fenestrae + fourth femoral trochanter; splits at ~248 Ma into **Pseudosuchia** (crocodilian line) vs. **Avemetatarsalia** (pterosaurs + dinosaurs/birds).
   * **Lepidosauria (Sibling Lineage to Archosaurs)**: Transverse cloacal slit, skin shed in large sheets/flakes; includes **Rhynchocephalia** (tuataras) and **Squamata** (lizards, snakes, and Cretaceous marine **Mosasauridae**).
3. **The Dinosaur Split (~235 Ma, Late Triassic) & Theropod Context**:
   * **Saurischia**: **Sauropodomorpha** + **Theropoda** (*Ceratosauria*, *Megalosauroidea/Spinosauridae*, *Allosauroidea*, and feathered **Coelurosauria** $\rightarrow$ **Tyrannosauroidea** vs. **Maniraptora** [dromaeosaurs + birds]).
   * **Ornithischia**: **Thyreophora** (stegosaurs, ankylosaurs) + **Neornithischia** (hadrosaurs, pachycephalosaurs, ceratopsians).

---

## 4. Open-Source Scientific APIs & Security Architecture

All external integrations are **keyless, public open-science endpoints** enforced by both `index.html` Content Security Policy (`connect-src`, `img-src`) and `ALLOWED_SCIENTIFIC_HOSTS` in `src/services/scientificApiClient.ts`:

1. **[Paleobiology Database (PBDB) Data Service v1.2](https://paleobiodb.org/data1.2/)**: Taxonomic children (`taxa/list.json`), stratigraphic age intervals (`early_age`, `late_age`), ecological traits, and plate-reconstructed fossil coordinates (`occs/list.json?show=coords,paleoloc,time,strat`).
2. **[GPlates Web Service](https://www.gplates.org/)** ([GPlates Portal](https://portal.gplates.org/)): 2D GeoJSON reconstructed continental coastlines (`reconstruct/coastlines/?time=67&model=MERDITH2021`).
3. **[Open Tree of Life (OToL) API v3](https://github.com/OpenTreeOfLife/phylesystem-api)** ([About OToL](https://tree.opentreeoflife.org/about/open-tree-of-life)): Synthetic phylogenetic subtrees (`tree_of_life/induced_subtree`) and taxonomic name resolution (`tnrs/match_names`).
4. **[PhyloPic API v2](https://api-docs.phylopic.org/v2/index.html)** ([API Recipes](https://www.phylopic.org/articles/api-recipes)): CC0/CC-BY organism silhouettes (`api.phylopic.org/nodes`).
5. **[Macrostrat API v2](https://macrostrat.org/)** ([Macrostrat Tiles](https://tiles.macrostrat.org/)) & **[GBIF API](https://techdocs.gbif.org/en/openapi/)**: Official ICS chronostratigraphic stage boundaries, hex colors, and taxonomic name resolution fallbacks.
6. **[Wikimedia Action API](https://en.wikipedia.org/w/api.php)** & **[Wikimedia Commons](https://upload.wikimedia.org/)**: Batched MediaWiki `pageimages` queries for verified CC/Public Domain photos.
