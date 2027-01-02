# Clade Explorer — Tree of Life, Evolutionary Journeys & Paleogeography

**Live App:** [https://clade.kosterman.com](https://clade.kosterman.com) *(deployment tracked in Phase 4)*

**Clade Explorer** is a 100% static, installable, offline-first Progressive Web App (PWA) for exploring the **Tree of Life** from LUCA to living and fossil species. Built with React 19, TypeScript, and Vite, it combines a curated 146-taxon evolutionary backbone with live open-science lookups, guided evolutionary journeys, an interactive MRCA challenge game, and a synchronized 2D deep-time paleogeographic atlas (`4,200 Ma → 0 Ma`).

---

## Core Modes & Overlay Sheets

### 4 Root Modes
- **Explore:** Spotlight hero card (synapomorphies, vital pills, natural history summary, extinction status, and open-license media attribution) paired with a 4-section spatial crossroads (*Immediate Ancestor → Diverging Daughter Lineages → Sister Lineages → Deep Time-Lapse Ribbon*).
- **Journeys:** 6 guided evolutionary tours (42 curated stops), 14 major evolutionary leaps, and landmark sister-clade splits (e.g., *Synapsida* vs. *Sauropsida*, *Archosauria* vs. *Lepidosauria*, *Saurischia* vs. *Ornithischia*).
- **Who's Closer?:** 12 phylogenetically verified Most Recent Common Ancestor (MRCA) challenges with score, streak, explanations, and one-tap launch into the MRCA Comparator.
- **Field Guide:** Discovery mastery progress across 6 non-ROOT domains (`ANIMAL`, `PLANT`, `FUNGI`, `BACTERIA`, `ARCHAEA`, `PROTIST`), collection tabs (`Discovered`, `Bookmarked`, `Milestones`, `All Taxa`), and a 5-column desktop **Rank Matrix** lens.

### 5 Overlay Sheets (Plus Inline Desktop Paleogeographic Panel)
- **Search:** Debounced 4-way iNaturalist + GBIF + local search with extant-first ranking, domain/extinct/bookmarked filters, and an *All Results* dialog.
- **MRCA Comparator:** Dual-organism divergence finder comparing shared LUCA ancestry paths and branching splits, with optional live **Open Tree of Life v3** synthetic MRCA verification.
- **Lineage Cladogram:** Full step-by-step ancestry rail from LUCA to the focal taxon.
- **2D Paleogeographic Atlas (`4,200 Ma → 0 Ma`):** Equirectangular atlas with offline continental outlines, live **GPlates** tectonic coastline reconstructions, **PBDB** fossil `paleolat`/`paleolng` localities, and URL-synced age/period scrubbing.
- **About & Live Provenance Ledger:** Educational/no-warranty/wildlife-safety disclaimers, privacy disclosure, MIT & third-party licensing, the 14-host allowlist, and a live `ScientificProvenanceEntry` audit log with one-click cache reset.

---

## Offline-First PWA & Zero-Backend Privacy Notice

- **Installable & Offline-Ready:** Ships with a Web App Manifest (`public/manifest.webmanifest`), first-party MIT icons, notched safe-area insets, and a zero-dependency Service Worker (`public/sw.js`) that precaches the app shell and hashed `/assets/*` bundles. All 146 curated seed and fossil taxa, 6 tours, 14 leaps, 12 challenges, offline PaleoMap outlines, and CC0 SVG silhouettes work completely offline.
- **Zero Backend / Zero Third-Party Tracking:** There is no custom application server, database, or account system—zero cookies, zero third-party analytics/tracking scripts, zero user accounts, and zero personal data (PII) collection. Top-level mode switches emit cookieless, per-page-load deduplicated first-party pings (`/_feature/*`); see the [kosterman.com Privacy Notice](https://kosterman.com/privacy.html). Discovery progress, bookmarks, game score/streak, and bounded cached taxa/thumbnails stay exclusively in your browser's local storage and Service Worker caches.
- **Direct Scientific API Transparency:** When you search or resolve taxa online, your browser **contacts the 14 allowlisted public scientific API and media CDN hosts directly** (those external services receive standard HTTP request metadata such as your visitor IP address). Requests honor debouncing, timeouts, and local caching. Use **Clear Local Cache** inside **About & Provenance** (`?sheet=about`) at any time to purge cached scientific data.

---

## Strict 14-Host Scientific Allowlist & Attributions

Every external `fetch` routes through [`src/services/scientificApiClient.ts`](./src/services/scientificApiClient.ts) and is enforced by the Content Security Policy in [`index.html`](./index.html). Third-party taxonomic records, fossil occurrences, maps, and media remain the property of their respective creators and repositories:

- **iNaturalist** (`api.inaturalist.org`, `inaturalist-open-data.s3.amazonaws.com`, `static.inaturalist.org`): Open-licensed photos only (CC0, CC-BY, CC-BY-NC; All-Rights-Reserved photos with null license are excluded).
- **GBIF Backbone Taxonomy** (`api.gbif.org`): Taxonomic hierarchy & nomenclature (CC0 / CC-BY).
- **Wikipedia & Wikimedia Commons** (`en.wikipedia.org`, `commons.wikimedia.org`, `upload.wikimedia.org`, `thumb.wikimedia.org`): Encyclopedic summaries and media with extracted `extmetadata` artist & license tags (CC BY-SA / Public Domain).
- **Paleobiology Database (PBDB v1.2)** (`paleobiodb.org`): Stratigraphic ranges & fossil paleocoordinates (CC BY 4.0).
- **Open Tree of Life (OTOL v3)** (`api.opentreeoflife.org`): Synthetic tree MRCA & TNRS verification (CC0).
- **GPlates Web Service & Macrostrat** (`gws.gplates.org`, `macrostrat.org`): Plate coastline reconstructions & chronostratigraphy (CC BY 4.0).
- **PhyloPic v2 & Curated Silhouettes** (`api.phylopic.org`, `images.phylopic.org`): Organism silhouettes (CC0 / CC-BY / CC0 1.0).

Independent open-source project with no Google, Android, or Google Play endorsement or affiliation.

---

## Educational Use, No Warranty & Wildlife Safety Disclaimer

Clade Explorer is provided strictly for **educational and informational purposes** on an **"as is"** basis, **without warranty of any kind** (express or implied). There is **no guarantee of scientific accuracy, completeness, or current taxonomic consensus**.

**Not for safety, medical, or wildlife-identification decisions:** never rely on this application to identify wild organisms. **Do not eat, forage, or handle wildlife (including plants, fungi, animals, or microbes) based on this app.**

### Agentic Development & Algorithm Verification Note

Clade Explorer is built through **human-directed agentic software engineering**—pairing frontier planning models with fast execution agents under repository-level governance ([`AGENTS.md`](./AGENTS.md), [`ARCHITECTURE.md`](./ARCHITECTURE.md), and [`ROADMAP.md`](./ROADMAP.md)). Pure domain boundaries (`src/domain/`), strict 14-host audited scientific fetch guards, and isolated Git worktree feature branches keep changes modular and verifiable through `npm run verify` (strict TypeScript, `node:test` domain/SSR/Service Worker/hygiene suites, and Vite PWA build) plus headless browser checks.

> **Domain Expertise & Verification Note:** I am not an expert in mathematics, physics, or evolutionary biology, and the formulas, paleogeographic projection polynomials, phylogenetic traversal/MRCA algorithms, and temporal mappings shown or used in this project have not been independently verified by domain experts. Treat this app as an interactive educational exploration rather than an authoritative scientific reference.

See [Architecture & Engineering Notes](https://kosterman.com/architecture.html) for the portfolio-wide cloud, security, and agentic engineering blueprint.

---

## Repository Structure

```text
clade-explorer/
├── index.html                        # Entry HTML with strict 14-host CSP & PWA meta tags
├── public/
│   ├── manifest.webmanifest          # Standalone installable PWA manifest & shortcuts
│   ├── sw.js                         # Zero-dependency offline Service Worker (14-host bounded SWR)
│   ├── favicon.svg                   # First-party vector icon
│   ├── apple-touch-icon.png          # 180×180 iOS home-screen icon
│   └── icons/                        # 192×192, 512×512, maskable 512×512, and SVG icons
├── scripts/
│   └── generatePwaIcons.mjs          # Deterministic zero-dependency PNG/SVG icon generator
├── src/
│   ├── main.tsx                      # React 19 entry + production Service Worker registration
│   ├── App.tsx                       # 4-mode locked-viewport shell & 5 overlay sheets
│   ├── state/
│   │   └── useCladeExplorerController.ts
│   ├── components/                   # Explore, Journeys, Game, Field Guide, Modals, Sheets, Badges
│   ├── domain/                       # Pure taxonomy, extinction inference, geochronology, URL codec
│   ├── services/                     # 14-host API client, online repo, thumbnails, SW policy
│   ├── data/                         # 146 seed/fossil taxa, journeys, leaps, challenges, silhouettes
│   └── styles/mobileTheme.css        # Accessible dark/light tokens, safe-area insets, >=48px targets
├── tests/                            # Native node:test suite (domain, render, SW, hygiene)
├── docs/PARITY.md                    # Mobile-to-PWA parity specification
├── ARCHITECTURE.md                   # System architecture reference
├── ROADMAP.md                        # Delivery roadmap
├── LICENSE                           # MIT License
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Local Development & Verification

```bash
git clone https://github.com/jkos21/clade-explorer.git
cd clade-explorer
npm install
npm run dev
```

Verification commands:

```bash
npm run verify      # TypeScript strict check + node:test suite + Vite production build
npm run test:spec   # Per-test verbose specification output
npm run preview     # Preview built dist/ bundle locally
```

---

## License

Application source code is licensed under the [MIT License](./LICENSE).
