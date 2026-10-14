# Clade Explorer — Architecture & Paleontological Domain Specification

> **Purpose**: A local-first, zero-bloat, privacy-respecting browser application for exploring **phylogenetic tree slices**, **taxonomic rank windows**, **sister-clade dichotomies**, and **synchronized 2D paleogeographic Earth maps**. Engineered for rapid agentic development in Antigravity on macOS (MacBook Pro M4 Pro).

---

## 1. Confirmed Architectural Decisions

1. **Focused Main Stage with 4-Way View Toggle**:
   * **Persistent Header & Filter Bar**: Displays the active taxon's full evolutionary breadcrumb (*Amniota $\rightarrow$ Sauropsida $\rightarrow$ Archosauria $\rightarrow$ Dinosauria $\rightarrow$ Theropoda $\rightarrow$ Coelurosauria $\rightarrow$ Tyrannosauroidea $\rightarrow$ Tyrannosauridae $\rightarrow$ Tyrannosaurus rex*), quick-jump presets, and simple filters (Diet, Era, Extant/Extinct).
   * **Main Stage Switcher** (one focused canvas at a time, switching instantaneously with preserved selection state):
     1. **`🪟 Rank Windows`**: Synchronized Miller/Bento columns across taxonomic levels (*Superfamily $\rightarrow$ Family $\rightarrow$ Subfamily $\rightarrow$ Genus $\rightarrow$ Species*), making it effortless to see *T. rex* alongside *T. mcraeensis*, sister genera (*Tarbosaurus*, *Zhuchengtyrannus*, *Daspletosaurus*), and sibling subfamily *Albertosaurinae* (*Albertosaurus*, *Gorgosaurus*).
     2. **`🌿 Clade Slice Tree`**: Interactive SVG cladogram that renders **Tyrannosauridae** as a collapsible node inside **Tyrannosauroidea** and **Coelurosauria** alongside sibling **Theropoda** clades (**Maniraptora** [dromaeosaurs + birds], **Allosauroidea**, etc.), complete with interactive **Synapomorphy Innovation Badges** anchored along branches.
     3. **`⚖️ Sister-Clade Splits`**: Side-by-side Fork Inspector comparing major evolutionary dichotomies (**Synapsida/Therapsida vs. Sauropsida**, **Archosauria vs. Lepidosauria**, **Pseudosuchia vs. Avemetatarsalia**, **Saurischia vs. Ornithischia**).
     4. **`🗺️ 2D Paleogeographic Atlas`**: Flat 2D equirectangular paleogeographic map synced to the active taxon's age in Millions of Years Ago ($\text{Ma}$), rendering continental configurations (**Laramidia**, **Appalachia**, **Western Interior Seaway**, **Pangaea**, **Gondwana**) with live [GPlates Web Service](https://www.gplates.org/) GeoJSON coastline overlays and [Paleobiology Database (PBDB)](https://paleobiodb.org/data1.2/) plate-reconstructed fossil localities (`paleolat`, `paleolng`).
   * **Persistent Bottom Bar — Nonlinear $\sqrt{\text{Ma}}$ Chronostratigraphic Scrubber**:
     * Uses nonlinear square-root scaling across $350\text{ Ma} \rightarrow 0\text{ Ma}$ with official [ICS International Chronostratigraphic Chart](https://stratigraphy.org/chart/) stage colors and one-click milestone presets.
2. **High-Value Concepts Adopted from `phylife` (Zero Friction)**:
   * **Zero-Framework Vanilla TypeScript + Vite Stack**: Eliminates React/Zustand dependency chains so builds, typechecks, and `node --experimental-strip-types` verification scripts execute in milliseconds with zero supply-chain surface area.
   * **Synapomorphy & Evolutionary Innovation Badges**: Anchors anatomical innovations (*Amniotic Egg*, *Single Temporal Fenestra*, *Antorbital Fenestra*, *D-Shaped Premaxillary Teeth*, *Stereoscopic Binocular Vision*) directly to clade branches.
   * **Nonlinear $\sqrt{\text{Ma}}$ Timescale Slider**: Gives rich scrubber resolution to the Mesozoic ($252\text{–}66\text{ Ma}$) and Cenozoic ($66\text{–}0\text{ Ma}$) while keeping the Carboniferous and Permian ($350\text{–}252\text{ Ma}$) accessible on a single bar.
   * **Deterministic Offline Seed + Live Provenance Ledger**: Boots instantaneously offline from `src/data/canonicalSplits.ts` while logging every live API request in an inspectable **Security & Provenance Drawer**.

---

## 2. Domain Translation: Intuitive Questions $\rightarrow$ Scientific Models

| Intuitive Question | Paleontological / Cladistic Term | How Clade Explorer Models It |
| :--- | :--- | :--- |
| **"Slices" of the tree of life** | **Chronostratigraphic Horizon (Isochrone Slice)** & **Cladistic Subtree Slice** | Scrubs to any age (e.g., *67 Ma, Late Cretaceous Maastrichtian*) to highlight lineages alive in that horizon, or isolates a bounded 3-tier vertical slice (Parent $\rightarrow$ Focal Clade $\rightarrow$ Immediate Children). |
| **"Windows" into families, genera, and everything at each level** | **Taxonomic Rank Hierarchy & Crown/Stem Membership** (*Superfamily $\rightarrow$ Family $\rightarrow$ Subfamily $\rightarrow$ Genus $\rightarrow$ Species*) | Synchronized columns in **`🪟 Rank Windows`** where clicking Family **Tyrannosauridae** displays its subfamilies (**Tyrannosaurinae** vs. **Albertosaurinae**), all constituent genera, and valid species. |
| **"Pick *T. rex* and see its immediate relatives; see tyrannosaurids as a node in theropods"** | **Sister Taxa, Monophyletic Clade Collapsing, & Focal Ego-Phylogeny** | Collapses **Tyrannosauridae** into a single interactive node inside **Tyrannosauroidea** and **Coelurosauria** in **`🌿 Clade Slice Tree`** to show its relationship to **Maniraptora** and **Allosauroidea**, or expands it in one click to reveal *T. rex* and its closest cousins. |
| **"Key groupings like synapsids/therapsids and archosaurs vs. their sibling lineage"** | **Sister-Clade Dichotomies & Synapomorphies** (shared derived traits) | Side-by-side comparison cards in **`⚖️ Sister-Clade Splits`** detailing divergence ages, geological context, diagnostic traits, and extant survivors. |
| **"Timeline of the Earth and its geography at the time of a selected taxon"** | **ICS Chronostratigraphy + Tectonic Plate Reconstruction & Paleocoordinates** | Selecting any clade snaps the bottom timeline to its midpoint age (e.g., $67\text{ Ma}$ for *T. rex*) and updates the **`🗺️ 2D Paleogeographic Atlas`** with reconstructed continents and PBDB fossil coordinates. |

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

All external integrations are **keyless, public open-science endpoints** enforced by both `index.html` Content Security Policy (`connect-src`) and `ALLOWED_SCIENTIFIC_HOSTS` in `src/services/scientificApiClient.ts`:

1. **[Paleobiology Database (PBDB) Data Service v1.2](https://paleobiodb.org/data1.2/)**: Taxonomic children (`taxa/list.json`), stratigraphic age intervals (`early_age`, `late_age`), ecological traits, and plate-reconstructed fossil coordinates (`occs/list.json?show=coords,paleoloc,time,strat`).
2. **[GPlates Web Service](https://www.gplates.org/)** ([GPlates Portal](https://portal.gplates.org/)): 2D GeoJSON reconstructed continental coastlines (`reconstruct/coastlines/?time=67&model=MERDITH2021`).
3. **[Open Tree of Life (OToL) API v3](https://github.com/OpenTreeOfLife/phylesystem-api)** ([About OToL](https://tree.opentreeoflife.org/about/open-tree-of-life)): Synthetic phylogenetic subtrees (`tree_of_life/induced_subtree`) and taxonomic name resolution (`tnrs/match_names`).
4. **[PhyloPic API v2](https://api-docs.phylopic.org/v2/index.html)** ([API Recipes](https://www.phylopic.org/articles/api-recipes)): CC0/CC-BY organism silhouettes (`api.phylopic.org/nodes`).
5. **[Macrostrat API v2](https://macrostrat.org/)** ([Macrostrat Tiles](https://tiles.macrostrat.org/)) & **[GBIF API](https://techdocs.gbif.org/en/openapi/)**: Official ICS chronostratigraphic stage boundaries, hex colors, and extant species counts.
