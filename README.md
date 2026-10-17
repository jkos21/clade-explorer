# 🦖 Clade Explorer — Evolutionary Slices, Rank Windows & Paleogeography

**Clade Explorer** is a local-first, privacy-hardened interactive web application for exploring **phylogenetic tree slices**, **taxonomic rank windows** (Order $\rightarrow$ Family $\rightarrow$ Subfamily $\rightarrow$ Genus $\rightarrow$ Species), **sister-clade dichotomies** (e.g., *Synapsida* vs. *Sauropsida*, *Archosauria* vs. *Lepidosauria*, *Tyrannosauridae* within *Theropoda*), and **synchronized deep-time Earth paleogeography**.

---

## ✨ Core Capabilities

* **🪟 Taxonomic Rank Windows ("Lenses into Every Level")**:
  * Step cleanly across taxonomic levels (*Superfamily* $\rightarrow$ *Family* $\rightarrow$ *Subfamily* $\rightarrow$ *Tribe* $\rightarrow$ *Genus* $\rightarrow$ *Species*) in synchronized Miller/Bento columns.
  * Pick *Tyrannosaurus rex* to immediately see its sibling species (*T. mcraeensis*), sister genera in **Tyrannosaurinae** (*Tarbosaurus*, *Zhuchengtyrannus*, *Daspletosaurus*), and sibling subfamily **Albertosaurinae** (*Albertosaurus*, *Gorgosaurus*).
* **🌿 Collapsible Clade Slices ("Nodes in Context")**:
  * Collapse **Tyrannosauridae** into a single node inside **Tyrannosauroidea** and **Coelurosauria** to inspect how tyrannosaurs relate to other **Theropoda** (**Maniraptora** / Dromaeosaurs & Birds, **Ornithomimosauria**, **Allosauroidea**, **Spinosauridae**) without drowning in millions of unrelated branches.
* **⚖️ Sister-Clade Split Inspector ("Fork Landmarks")**:
  * Dedicated comparison views for landmark evolutionary divergences:
    * **Amniota (~312 Ma)**: **Synapsida / Therapsida** (mammal line) vs. **Sauropsida** (reptile/bird line).
    * **Sauria (~260 Ma)**: **Archosauria** (crocodilians, pterosaurs, dinosaurs, birds) vs. **Lepidosauria** (tuataras, lizards, snakes, mosasaurs).
    * **Archosauria (~248 Ma)**: **Pseudosuchia** (crocodilian line) vs. **Avemetatarsalia** (pterosaur + dinosaur/bird line).
    * **Dinosauria (~235 Ma)**: **Saurischia** (*Theropoda* + *Sauropodomorpha*) vs. **Ornithischia** (armored, duck-billed, and horned dinosaurs).
* **🌍 Synchronized Earth Timeline & Paleogeography**:
  * Selecting any species, genus, or family snaps the [ICS International Chronostratigraphic Chart](https://stratigraphy.org/chart/) timeline to its geological window (e.g., *68–66 Ma, Late Cretaceous Maastrichtian*), renders continental plates via the [GPlates Web Service](https://www.gplates.org/), and plots fossil localities from the [Paleobiology Database (PBDB)](https://paleobiodb.org/data1.2/).
* **🔒 Security, Privacy & Full Observability**:
  * Zero telemetry, zero API keys, and a strict Content Security Policy (`connect-src` allowlist).
  * Offline-first canonical backbone (`src/data/canonicalSplits.ts`) paired with an auditable scientific API gateway (`src/services/scientificApiClient.ts`) that records provenance, latency, and cache state for every request.

---

## 📂 Repository Structure

```text
clade-explorer/
├── ARCHITECTURE.md                              # Deep-dive domain & system architecture spec
├── AGENTS.md                                    # Always-on Antigravity agent guidelines
├── GEMINI.md                                    # Project-level declarative rules
├── .agent/
│   ├── rules/
│   │   ├── security-and-privacy.md              # CSP, allowlist, & zero-telemetry rules
│   │   └── phylogenetic-domain-model.md         # Cladistics, rank windows, & time-slice rules
│   ├── skills/
│   │   ├── pbdb-paleo-query/SKILL.md            # Paleobiology Database API v1.2 skill
│   │   ├── gplates-paleogeography/SKILL.md      # GPlates & Macrostrat paleogeography skill
│   │   └── otol-phylopic-resolver/SKILL.md      # Open Tree of Life & PhyloPic API skill
│   └── workflows/
│       └── dev-verify.md                        # Verification & build workflow
├── src/
│   ├── domain/                                  # Pure, side-effect-free domain logic
│   │   ├── geochronology.ts                     # Timeline scale, period bounds, temporal state
│   │   └── phylogeny.ts                         # Tree traversal, MRCA, near neighbors, search
│   ├── types/
│   │   └── lineage.ts                           # Core TypeScript domain & provenance schemas
│   ├── data/
│   │   ├── canonicalSplits.ts                   # Offline-first seed of key splits & Tyrannosauridae
│   │   ├── extendedTaxa.ts                      # Denisovans, Neanderthals, megafauna
│   │   └── taxonSilhouettes.ts                  # Offline CC0 SVG archetypes
│   ├── services/
│   │   ├── scientificApiClient.ts               # Allowlisted, provenance-logged API gateway
│   │   └── thumbnailService.ts                  # MediaWiki batching & thumbnail caching
│   ├── views/                                   # Stage renderers (Zoom, Matrix, Map, Splits, Popover)
│   ├── main.ts                                  # App orchestration & event wiring
│   └── styles.css
├── tests/                                       # Native node:test unit test suite
├── index.html                                   # App entry with strict CSP header
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 🚀 Quickstart (Antigravity Handoff)

```bash
cd clade-explorer
npm install
npm run typecheck
npm run dev
```
