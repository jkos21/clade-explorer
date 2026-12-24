# Clade Explorer — Mobile v8.0.2 to PWA Parity Specification

> **Source of truth:** `clade-explorer-mobile` (`v8.0.2`, `versionCode 10`) defines the feature set, taxonomy invariants, dataset breadth, and mobile-first information architecture for the unified **Clade Explorer PWA** (`https://clade.kosterman.com`).
> **Scope:** Target architecture for Phase 1–2 convergence. Existing web-only strengths (deep-time PaleoMap, OTOL v3 synthetic MRCA verification, provenance audit log, offline CC0 silhouettes, URL deep-linking) are integrated into the mobile-first experience rather than dropped.
> **Locked contracts:** [`src/domain/contracts.ts`](../src/domain/contracts.ts) · [`src/services/contracts.ts`](../src/services/contracts.ts) · [`src/domain/routeContracts.ts`](../src/domain/routeContracts.ts)
> *(Note: relative links stay strictly inside this repository.)*

---

## 1. Feature Matrix (Android v8.0.2 → Unified PWA)

Every source module under `clade-explorer-mobile/app/src/main` is accounted for below with its disposition: **Port**, **Merge**, or **Drop**.

| Mobile Source (`app/src/main/...`) | Mobile Behavior & UX | Target PWA Module / Route | Action |
| :--- | :--- | :--- | :--- |
| `AndroidManifest.xml`, `MainActivity.kt` | Single-activity edge-to-edge Compose host (`INTERNET` permission only, no deep links, no `NavHost`). Initializes `TaxonomyDatabase` and renders `HomeScreen`. | `index.html`, `src/main.tsx`, `src/App.tsx` | **Merge** — Keep `100dvh` + `viewport-fit=cover` safe-area insets; add URL query-state + `popstate` back-stack replacing Android `BackHandler`. |
| `ui/CladeExplorerViewModel.kt` | `StateFlow` controller managing 4 root `AppMode`s, focal taxon + parent/children/sisters/ancestry slices, navigation trail (max 25), `discoveredIds` (8 seeded), `bookmarkedIds` (4 seeded), 220 ms debounced search & compare search with cancellable jobs, active journey + step index, `WhosCloserGameState` (score/streak/totalAnswered), and `_topologyRevision`. Note: `showSeedRebuildBanner` is hardcoded `false`. | `src/state/useCladeExplorerController.ts` | **Port** (persist `discoveredIds` & `bookmarkedIds` in `localStorage`; cancel in-flight fetches with `AbortController`); **Drop** `showSeedRebuildBanner` end-user UI. |
| `model/TaxonNode.kt`, `TaxonRank.kt`, `DomainType.kt`, `AncestryStep.kt`, `DiscoveryModels.kt` | Immutable taxon record, 24 ranks (levels 1–14), 7 `DomainType`s (`ANIMAL`, `PLANT`, `FUNGI`, `BACTERIA`, `ARCHAEA`, `PROTIST`, `ROOT`), `AncestryStep`, `AppMode`, `EvolutionaryJourney`, `JourneyStop`, `EvolutionaryLeap`, `WhosCloserChallenge`. | `src/domain/contracts.ts` | **Port + Merge** — String literal unions (no TS `enum`, compatible with Node `--experimental-strip-types`). Adds optional web `StratigraphicInterval`, `media: TaxonMediaAttribution`, `pbdbTaxonNo`, `ottId`, and `root` rank (level 0). |
| `data/TaxonDataSets.kt` | 71 seed taxa (`ROOT`: 5, `ANIMAL`: 66; 59 extant, 12 extinct; 4 `upload.wikimedia.org` URLs). | `src/data/seedTaxa/coreAnimalTaxa.ts` | **Port + Merge** optional stratigraphic Ma intervals and CC attribution metadata. |
| `data/SlothAndXenarthraDataSets.kt` | 25 Xenarthra/sloth seed taxa (`ANIMAL`; 16 extant, 9 extinct; all 25 with `upload.wikimedia.org` URLs). | `src/data/seedTaxa/slothXenarthraTaxa.ts` | **Port + Merge** optional stratigraphic Ma intervals and CC attribution metadata. |
| `data/PlantMicrobeDataSets.kt` | 31 invertebrate, shark, plant, fungi, bacteria, and archaea seed taxa (26 extant, 5 extinct; 0 pre-seeded URLs). | `src/data/seedTaxa/plantMicrobeTaxa.ts` | **Port + Merge** optional stratigraphic Ma intervals. |
| `data/DiscoveryContentRepository.kt` | 6 `EvolutionaryJourney`s (42 `JourneyStop`s), 14 `EvolutionaryLeap`s, 12 `WhosCloserChallenge`s. | `src/data/discoveryContent.ts` | **Port** verbatim IDs and validated relationships. |
| `data/TaxonomyDatabase.kt` | Offline seed registry + persistent absorbed-taxa cache, ~220+ `knownExtinctCladesAndGenera`, 22 `knownExtinctSpeciesNames`, `scientificSynonyms`, `hasUnmistakableExtinctText` (with living-fossil/relatives guards), `inferIsExtinct`, `normalizeTaxonExtinction`, 2-pass `absorbTaxa` (ID aliasing + placeholder replacement + re-parenting), 3-pass `normalizeExtinctionAcrossCache` (upward genus/family/subfamily + downward descendant propagation skipping `luca`), `getAncestryToLuca`, `computeMrcaComparison`, 6-key `rankAndSortResults` (extant-first), `getFeaturedTaxa` (17 IDs), `isPlaceholderImageUrl` (`images.unsplash.com` block). | `src/domain/extinctionInference.ts`, `src/domain/taxonomyDatabase.ts` | **Port** pure domain logic (no DOM/storage coupling); plug `localStorage` persistence behind a small adapter in `src/state/`. |
| `data/online/OnlineTaxonomyRepository.kt` | 4-way concurrent search (iNaturalist autocomplete + taxa, GBIF search + suggest), parallel taxon detail resolution (iNaturalist + GBIF + Wikipedia REST summary), `buildAncestryPathToLuca` milestone stitching, sibling/descendant hydration, Wikipedia PageImages + Wikimedia Commons fallback, `isNonRepresentativeDiagramUrl` SVG/map/icon filter. | `src/services/onlineTaxonomyService.ts` (via `scientificApiClient.ts`) | **Port + Upgrade** — Route every request through `auditedScientificFetch` with `ProvenanceRecord` logging; parse per-photo CC license & attribution; drop custom `User-Agent` header and add `origin=*` for browser CORS. |
| `ui/screens/HomeScreen.kt` | Root host with `FloatingModeCommandDock` (4 modes + badges: journeys `"6"`, game `"🔥$streak"`, field guide `"$discoveredCount"`), `EXPLORE` stage list, `BackHandler` priority stack, and modal/sheet hosts (`MrcaCompareModal`, `SearchOverlaySheet`, `LineageCladogramModalSheet`). | `src/components/shell/BottomModeDock.tsx`, `src/components/explore/ExploreStage.tsx`, `src/components/sheets/LineageCladogramSheet.tsx` | **Port** — Route `?mode=explore&taxon=<id>`; sync dock/sheet overlays with URL query params and `popstate`. |
| `ui/components/SpeciesSpotlightCard.kt` | 355 dp full-bleed hero image, top floating glass bar (Back, History trail toggle, `"N steps from LUCA"` pill, Search, MRCA Compare, Random clade, Bookmark), online resolution banner, synapomorphy callout, vital attribute pills, expandable natural history (>140 chars). | `src/components/explore/SpeciesSpotlightCard.tsx` | **Port + Upgrade** — Raise top bar icon buttons from 30–38 dp to **≥ 48 px** touch targets; add visible CC attribution/license chip; add PaleoMap quick-launch button. |
| `ui/components/SpatialCrossroadsView.kt` | 4 spatial sections: `↑` immediate ancestor card, `↓` 2-col daughter clade photo grid (extant/extinct counts + terminal leaf state with MRCA CTA), `↔` sister clades horizontal carousel with `Compare ⇄` pill, `⏳` LUCA deep time-lapse ribbon + `"Open Full Cladogram"` button. | `src/components/explore/SpatialCrossroadsView.tsx` | **Port + Merge** inline depth-2 descendant expansion from `DescendantTree` and `Cached` badge from `SiblingCladesView`. |
| `ui/screens/JourneysScreen.kt` (+ `ActiveJourneyBanner`) | Segmented header switching between **Guided Evolutionary Tours** (6 hero cards) and **Major Evolutionary Leaps** (14-item vertical timeline); exports `ActiveJourneyBanner` displayed inside `ExploreStage` during active tours. | `src/components/journeys/JourneysScreen.tsx`, `src/components/journeys/ActiveJourneyBanner.tsx` | **Port + Merge** — Route `?mode=journeys`; integrate web's canonical Sister-Clade Dichotomy cards (`CANONICAL_SPLITS`) launching into `MrcaCompareModal` or `ExploreStage`. |
| `ui/screens/WhosCloserGameScreen.kt` | Scoreboard (streak `🔥`, score `score/total`, `"Free MRCA Comparator ⇄"` button), puzzle progress, anchor card, side-by-side Candidate A/B choice cards, animated MRCA reveal (shared trait + farther contrast + fun fact), `"View Full Split in Comparator ⇄"` & `"Next Challenge →"`. | `src/components/game/WhosCloserGameScreen.tsx` | **Port** — Route `?mode=game`. |
| `ui/screens/FieldGuideScreen.kt` | Mastery progress header + `"Discover New Clade 🎲"`, 6 non-ROOT domain mastery filter cards, collection chips (`Discovered`, `Bookmarked`, `Evolutionary Milestones`, `All Taxa`), 2-col taxon card grid. | `src/components/fieldguide/FieldGuideScreen.tsx` | **Port + Merge** — Route `?mode=field-guide`; add optional Rank Matrix lens (`grid` / `matrix`) on tablet/desktop (≥ 900 px) preserving web's `LevelMatrixStage`. |
| `ui/components/MrcaCompareModal.kt` | Dual-picker dialog with 220 ms online search, 8 curated `"vs. X"` suggestion pills, swap button, A vs B endpoint cards, `MrcaHeroCard`, side-by-side divergence branch columns, shared LUCA ancestor strip. | `src/components/modals/MrcaCompareModal.tsx` | **Port + Merge** — Route `?sheet=compare&compare=<id>`; add live **OTOL v3 synthetic MRCA verification** badge. |
| `ui/components/SearchOverlaySheet.kt`, `TypeaheadSearch.kt` | Modal dialog with pill search input, online spinner, top-10 typeahead dropdown (`Absorbed (New)` / `Cached` badges), filter chips (`All Domains`, `Bookmarked`, 6 domains, `Extinct Fossils`, `Living`), 2-col featured/filtered grid, and `AllSearchResultsDialog` (extant/extinct/online filters + 3 sort modes). | `src/components/modals/SearchOverlaySheet.tsx` | **Port** — Route `?sheet=search`; **Drop** dead `SeedRebuildRecommendationBanner`. |
| `ui/components/AncestryCladogram.kt` | Numbered vertical rail from LUCA to focal taxon with synapomorphy callouts and click-to-jump navigation. | `src/components/sheets/LineageCladogramSheet.tsx` | **Port** — Route `?sheet=lineage`. |
| `ui/screens/TaxonDetailView.kt` | Standalone detail screen (hero, synapomorphy, vital details, parent, sister chips). Not mounted by mobile `HomeScreen`. | *(absorbed into `SpeciesSpotlightCard` + `SpatialCrossroadsView`)* | **Drop standalone** — Keep all unique fields inside `ExploreStage`. |
| `ui/components/SiblingCladesView.kt` | Standalone sibling list with `Cached` cloud badge and monotypic/root empty notices. Not mounted by mobile `HomeScreen`. | `SpatialCrossroadsView` sister carousel | **Merge / Drop standalone** — Carry over `Cached` badge and empty-state copy. |
| `ui/components/DescendantTree.kt` | Standalone recursive expandable tree (depth `< 2`). Not mounted by mobile `HomeScreen`. | `SpatialCrossroadsView` daughter grid | **Merge / Drop standalone** — Optional inline expand for grandchild clades. |
| `ui/components/DomainBadge.kt`, `ExtinctionBadge.kt` | Consistent domain pill/icon and `Alive (Extant)` vs `Extinct` status badge rendered across every view. | `src/components/common/DomainBadge.tsx`, `src/components/common/ExtinctionBadge.tsx` | **Port** — Enforce visibility across all card, row, modal, and game views. |
| `ui/components/SpeciesImage.kt` | Coil loader resolving remote image with domain-gradient fallback; no visible attribution text. | `src/components/common/SpeciesImage.tsx` | **Port + Upgrade** — Instant offline CC0 SVG silhouette (`CLS = 0`, explicit `aspect-ratio`), `loading="lazy"` on tiles / `fetchPriority="high"` on spotlight hero, visible license/attribution caption or accessible popover. |
| `ui/theme/Color.kt`, `Theme.kt`, `Type.kt` | Bio-emerald (`#10B981`), cyan (`#06B6D4`), amber (`#F59E0B`), dark (`#0B1410` / `#12221B`) & light (`#F7FAF8` / `#FFFFFF`) palettes, 6 domain colors, `ExtantGreen` (`#10B981`), `ExtinctCrimson` (`#F43F5E`), `ExtinctAmber` (`#FB923C`). Bug in mobile `Theme.kt`: light scheme reuses dark container colors. | `src/styles/mobileTheme.css` | **Port + Fix** — Define distinct accessible light-mode container tokens alongside dark-mode tokens; keep system font stack (zero external font CDNs). |

---

## 2. Taxonomy & UI Invariants to Port as `node:test` Cases

Every behavioral test from `TaxonomyDatabaseTest.kt` maps to a native `node:test` + `node:assert/strict` test runnable under `node --experimental-strip-types`:

| # | Test Case Name | Asserted Invariant |
| :--- | :--- | :--- |
| 1 | `lucaRootExists` | `getTaxonById('luca')` exists, `scientificName === 'LUCA'`, `domain === 'ROOT'`, `isExtinct === true`. |
| 2 | `lineageToLuca_terminatesAtLuca` | `homo-sapiens`, `tyrannosaurus-rex`, `bradypus-variegatus` (passing through `xenarthra` and `folivora`), and **every** seed node start at `luca` (`isRoot: true`) and end at target (`isTarget: true`) with zero cycles. |
| 3 | `searchSloth_findsAllExtantAndExtinctSlothsAndOrdersLivingFirst` | `searchTypeahead('sloth', 10)` returns 10 results with extant taxa first (`first().isExtinct === false`) including `folivora`, `bradypus-variegatus`, `bradypus-tridactylus`, `choloepus-hoffmanni`, `choloepus-didactylus`; `searchAllLocal('sloth')` returns `> 12` including `megatherium-americanum`, `megalonyx-jeffersonii`, `thalassocnus-natans`. |
| 4 | `absorbTaxa_cachesOnlineResultsAndUpdatesReport` | Absorbing unseeded `Acratocnus odontrigonus` (`online-inat-999991`) reports `newlyAbsorbedCount >= 1`, `seedRebuildRecommended === true`, and makes it immediately discoverable via `searchAllLocal('sloth')`. |
| 5 | `searchTypeahead_matchesCommonAndScientificNames` | Queries `human` → `homo-sapiens`, `Tyrannosaurus` → `tyrannosaurus-rex`, `Ginkgo` → `ginkgo-biloba`, `coli` → `escherichia-coli`. |
| 6 | `extinctionStatus_isAccurate` | `raphus-cucullatus` (`isExtinct: true`, non-null `extinctionTime`), `homo-sapiens` (`isExtinct: false`), `trilobita` (`isExtinct: true`). |
| 7 | `descendantTree_hasChildren` | `getChildren('mammalia')` and `getChildren('dinosauria')` are non-empty. |
| 8 | `navigationModesAndCrossroadsOrder` | Replaces obsolete `CladeTab` order check: verifies `AppMode` dock order `['explore', 'journeys', 'game', 'field-guide']` and `SpatialCrossroadsView` section order (`ancestor`, `descendants`, `sisters`, `timeline`). |
| 9 | `allSeedChildrenIdsResolveAndMajorLineagesHaveSiblings` | Every `childrenIds` reference across all seed taxa resolves; verified sister pairs: `homo`↔`pan`, `hominini`↔`gorillini`, `homininae`↔`ponginae`, `hominidae`↔`hylobatidae`, `sarcopterygii`↔`actinopterygii`, `amniota`↔`amphibia`, `folivora`↔`vermilingua`, `pilosa`↔`cingulata`. |
| 10 | `dynamicGenusFamilyAndSpecies_cachesSiblingsAndDescendantsInRepository` | Absorbing online `Felidae` → `Panthera`/`Felis` → `Panthera leo`/`Panthera tigris` resolves sibling `Felis` for `Panthera`, descendants `Panthera leo` & `Panthera tigris` for `Panthera`, sibling `Panthera tigris` for `Panthera leo`, and parent `Panthera` for `Panthera leo`. |
| 11 | `computeMrcaComparison_findsExactSharedAncestorAndDivergingPaths` | `homo-sapiens` vs `pan` → `hominini`; `homo-sapiens` vs `bradypus-variegatus` → `placentalia` (first branch steps `boreoeutheria` / `xenarthra`); `homo-sapiens` vs `tyrannosaurus-rex` → `amniota` (first branch steps `synapsida` / `sauropsida`). |
| 12 | `seedTaxa_doNotContainGenericUnsplashPlaceholderImages` | Zero seed records contain `images.unsplash.com`, and `isPlaceholderImageUrl` rejects blank and Unsplash URLs. |
| 13 | `discoveryContent_journeysAndLeapsAndWhosCloserAreValidAndPhylogeneticallySound` | `>= 6` journeys (all hero & stop IDs resolve), `>= 14` leaps (all `cladeId`s resolve), `>= 10` (12 seeded) Who's Closer challenges where `mrcaCloser.mrca.id === mrcaWithCloserId`, `mrcaFarther.mrca.id === mrcaWithFartherId`, and `mrcaCloser.sharedPathFromLuca.length > mrcaFarther.sharedPathFromLuca.length`. |
| 14 | `archaeopteryxAndExtinctLineages_markGenusFamilyAndChildrenAsExtinct` | Unflagged GBIF `Archaeopterygidae`, `Archaeopteryx`, `Archaeopteryx bavarica`, and `Archaeopteryx siemensii` normalize to `isExtinct: true` with Late Jurassic (`~150 Mya`) metadata and zero `"Extant"` / `"Holocene"` strings; unflagged `trilobita` child `Walliserops trifurcatus` inherits `isExtinct: true`; extant clades `aves`, `theropoda`, `dinosauria`, and `ginkgo-biloba` remain `isExtinct: false`. |
| 15 | `uiViewsAlwaysRenderExtinctionBadge` | SSR smoke test (`React.createElement` + `renderToStaticMarkup`) confirming `ExtinctionBadge` renders on `SpeciesSpotlightCard`, `SpatialCrossroadsView` cards, `SearchOverlaySheet` items, `FieldGuideScreen` cards, `MrcaCompareModal`, and `WhosCloserGameScreen`. |

Additional web-native tests retained: `geochronology.test.ts`, `paleoGeography.test.ts`, `urlState.test.ts`, and `ALLOWED_SCIENTIFIC_HOSTS` exact-match assertion updated to the 13-host contract.

---

## 3. Dataset Sizes & TypeScript Port Strategy

### 3.1 Mobile v8.0.2 & Existing Web Inventory

| Source Dataset | Entries | Domain / Content Breakdown | Extant / Extinct | Pre-Seeded Image Hosts |
| :--- | :---: | :--- | :---: | :--- |
| `TaxonDataSets.kt` | 71 | `ROOT`: 5, `ANIMAL`: 66 | 59 / 12 | `upload.wikimedia.org` (4 nodes) |
| `SlothAndXenarthraDataSets.kt` | 25 | `ANIMAL` (Xenarthra) | 16 / 9 | `upload.wikimedia.org` (25 nodes) |
| `PlantMicrobeDataSets.kt` | 31 | `ANIMAL`: 11, `PLANT`: 11, `FUNGI`: 4, `BACTERIA`: 3, `ARCHAEA`: 2 | 26 / 5 | None (0 nodes) |
| **Combined Mobile Seed Taxa** | **127** | 127 unique kebab-case IDs (`ANIMAL`: 102, `PLANT`: 11, `ROOT`: 5, `FUNGI`: 4, `BACTERIA`: 3, `ARCHAEA`: 2, `PROTIST`: 0) | **101 / 26** | **`upload.wikimedia.org` only (29 nodes)** |
| `DiscoveryContentRepository.kt` | 32 items | 6 `EvolutionaryJourney`s (42 stops), 14 `EvolutionaryLeap`s, 12 `WhosCloserChallenge`s | — | References seed taxon IDs |
| `TaxonomyDatabase.getFeaturedTaxa()` | 17 IDs | Curated featured landing/search set | — | References seed taxon IDs |
| Existing Web `canonicalSplits.ts` | ~67 clades | 4 `SisterCladeSplit`s + `SEED_PALEO_LOCALITIES` | Mixed | Offline CC0 silhouettes |
| Existing Web `extendedTaxa.ts` | Extended | Hominins (`homo-denisova`, `homo-floresiensis`), megafauna | Mixed | Offline CC0 silhouettes |
| Existing Web `taxonSilhouettes.ts` | Archetypes | Inline `data:image/svg+xml` CC0 silhouettes | — | Zero network |
| Existing Web `paleoOutlines.ts` | Coastlines | Equirectangular continental polygons for offline PaleoMap | — | Zero network |

*Note on `PROTIST`:* Zero seed taxa belong to `PROTIST` in mobile v8.0.2. `FieldGuideScreen` must handle `0/0` domain progress cleanly without `NaN` percentages; protist taxa appear automatically via online discovery.

### 3.2 TypeScript Port Strategy
1. **Canonical ID Convention:** Adopt mobile's **127 kebab-case IDs** (`luca`, `homo-sapiens`, `tyrannosaurus-rex`, `bradypus-variegatus`, etc.) as the primary ID space.
2. **Modular Seed Files (`src/data/seedTaxa/`):**
   - `coreAnimalTaxa.ts` (71 nodes from `TaxonDataSets.kt`)
   - `slothXenarthraTaxa.ts` (25 nodes from `SlothAndXenarthraDataSets.kt`)
   - `plantMicrobeTaxa.ts` (31 nodes from `PlantMicrobeDataSets.kt`)
   - `webFossilAdditions.ts` (web-only paleontological nodes grafted cleanly under mobile parent IDs, e.g., `homo-denisova`, `homo-floresiensis`, `dimetrodon`, `sphenodon-punctatus`, `edmontosaurus-annectens`, without breaking mobile MRCA or sister-clade assertions)
   - `legacyIdAliases.ts` (maps legacy web underscore IDs such as `root_luca` → `luca` and `species_tyrannosaurus_rex` → `tyrannosaurus-rex` for backward-compatible deep links)
   - `index.ts` (combines and exports `SEED_TAXA` and `FEATURED_TAXON_IDS`)
3. **Media Attribution Enrichment:** Wrap the 29 pre-seeded `upload.wikimedia.org` URLs in `TaxonMediaAttribution` objects (`source: 'WikimediaCommons'`, `license: 'CC BY-SA / Public Domain (Wikimedia)'`, descriptive `attribution`, `sourcePageUrl`).
4. **Paleogeography Stratigraphy:** Attach optional `stratigraphy: StratigraphicInterval` (`earlyAgeMa`, `lateAgeMa`, ICS era/period/epoch/stage/hex) so the PaleoMap sheet and chronological scrubber remain synchronized with both mobile seed taxa and fossil additions.
5. **Bounded Runtime Cache:** Persist online-absorbed taxa (max ~200 entries LRU) in `localStorage` under a versioned key, keeping the offline seed graph immutable at runtime.

---

## 4. Exact API Hosts, Endpoints, Browser CORS Rules & CSP

All runtime network calls are **free, read-only, unauthenticated HTTPS** requests routed exclusively through `src/services/scientificApiClient.ts`.

### 4.1 Complete Endpoint Catalog (22 Templates)

#### Mobile Taxonomy & Media Endpoints (from `OnlineTaxonomyRepository.kt`)
| Host | Method | Endpoint Template | Purpose |
| :--- | :--- | :--- | :--- |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa/autocomplete?q={q}&per_page=30` | Vernacular + scientific typeahead |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa?q={q}&per_page=25` | Primary taxon search by observation rank |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa?q={q}&per_page=8` | Exact scientific-name lookup |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa/{id}` | Taxon details, `ancestors`, `children`, `default_photo` |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa/{id1,id2,...}` | Batch-fetch missing `ancestor_ids` (≤ 30 IDs) |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa?parent_id={id}&per_page=30` | Direct children / siblings |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa?taxon_id={id}&rank=genus,species&per_page=25` | Fallback descendants when direct children empty |
| `api.inaturalist.org` | GET | `https://api.inaturalist.org/v1/taxa?taxon_id={id}&rank=species&per_page=5` | Representative photo for higher clades |
| `api.gbif.org` | GET | `https://api.gbif.org/v1/species/search?q={q}&datasetKey=d7dddbf4-2cf0-4f39-9b2a-bb099caae36c&status=ACCEPTED&limit=40` | GBIF Backbone full-text search |
| `api.gbif.org` | GET | `https://api.gbif.org/v1/species/suggest?q={q}&limit=20` | GBIF prefix autocomplete |
| `api.gbif.org` | GET | `https://api.gbif.org/v1/species/{key}` | Full GBIF taxon details |
| `api.gbif.org` | GET | `https://api.gbif.org/v1/species/match?name={name}` | Exact name → `usageKey` |
| `api.gbif.org` | GET | `https://api.gbif.org/v1/species/{key}/children?limit=30` | Direct children / siblings (filter out `SYNONYM`/`DOUBTFUL`) |
| `en.wikipedia.org` | GET | `https://en.wikipedia.org/api/rest_v1/page/summary/{title}` | Extract, description, thumbnail/original image |
| `en.wikipedia.org` | GET | `https://en.wikipedia.org/w/api.php?action=query&titles={titles}&prop=pageimages&redirects=1&piprop=original\|thumbnail&pithumbsize=800&format=json&origin=*` | Page image with redirect resolution (supports batching ≤ 50 titles) |
| `commons.wikimedia.org` | GET | `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch={q}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url\|mime\|extmetadata&iiurlwidth=800&format=json&origin=*` | Fallback media search (`jpeg`/`png`/`webp` only) + license/artist metadata |

#### Web-Native Paleontology, Phylogeny & Silhouette Endpoints (Retained)
| Host | Method | Endpoint Template | Purpose |
| :--- | :--- | :--- | :--- |
| `paleobiodb.org` | GET | `https://paleobiodb.org/data1.2/taxa/list.json?name={name}&show=attr,app,class,ecotaph&vocab=pbdb` | Fossil stratigraphic ranges (`early_age`, `late_age`) & children (`rel=children`) |
| `paleobiodb.org` | GET | `https://paleobiodb.org/data1.2/occs/list.json?base_name={name}&show=coords,paleoloc,time,strat&limit=150&vocab=pbdb` | Reconstructed fossil localities (`paleolat`, `paleolng`) |
| `api.opentreeoflife.org` | POST | `https://api.opentreeoflife.org/v3/tnrs/match_names` | Taxonomic Name Resolution (`ott_id`) |
| `api.opentreeoflife.org` | POST | `https://api.opentreeoflife.org/v3/tree_of_life/mrca` | Synthetic-tree MRCA live verification |
| `gws.gplates.org` | GET | `https://gws.gplates.org/reconstruct/coastlines/?time={ageMa}&model=MERDITH2021` | Reconstructed continental coastlines GeoJSON |
| `api.phylopic.org` | GET | `https://api.phylopic.org/nodes?filter_name={genus}&embed_primaryImage=true` | CC0 / CC-BY organism vector/raster silhouettes |
| `macrostrat.org` | GET | `https://macrostrat.org/api/v2/defs/intervals?...` | Optional ICS chronostratigraphic interval definitions |

### 4.2 Exact Allowlisted Host Set (13 HTTPS Hosts)

- **9 JSON API Hosts (`connect-src`):**
  `api.inaturalist.org`, `api.gbif.org`, `en.wikipedia.org`, `commons.wikimedia.org`, `paleobiodb.org`, `api.opentreeoflife.org`, `gws.gplates.org`, `api.phylopic.org`, `macrostrat.org`
- **4 Media CDN Hosts (`img-src`, and also `connect-src` so Service Worker runtime image caching passes CSP Level 3):**
  - `upload.wikimedia.org` (Wikipedia / Wikimedia Commons photos)
  - `images.phylopic.org` (PhyloPic vector/raster silhouettes)
  - `inaturalist-open-data.s3.amazonaws.com` (open-licensed CC0 / CC-BY / CC-BY-SA / CC-BY-NC iNaturalist observation photos hosted via AWS Open Data)
  - `static.inaturalist.org` (iNaturalist static photo CDN fallback for CC-licensed photos not yet mirrored to the Open Data bucket)

### 4.3 Browser CORS, Licensing, Attribution & Rate-Limit Rules
- **No custom `User-Agent` header:** Browsers forbid overriding `User-Agent` and trigger CORS preflight failures. Omit it on all `fetch()` calls.
- **MediaWiki CORS:** Always append `origin=*` to `en.wikipedia.org/w/api.php` and `commons.wikimedia.org/w/api.php` requests.
- **Per-photo license filtering:** Accept iNaturalist photos only when `license_code != null` (skip All-Rights-Reserved photos) and record `attribution` + `license_code` in `TaxonMediaAttribution`. Request `extmetadata` on Wikimedia Commons `imageinfo` calls to extract `Artist` and `LicenseShortName`.
- **Blocked hosts & diagram filtering:** Reject `images.unsplash.com` placeholders; exclude `.svg`, `range_map`, `distribution`, `locator`, `status_iucn`, `question_book`, `commons-logo`, and `red_pencil` filenames from photo slots.
- **Politeness & Privacy:** `AbortSignal.timeout(8000)` (or `10000` for GPlates/OTOL), 220 ms search debounce with `AbortController` cancellation, bounded in-memory / `localStorage` / Service Worker caches, zero PII, zero cookies, zero credentials, and a `ProvenanceRecord` logged for every request.

### 4.4 Target Content Security Policy (Both `index.html` & Edge Headers)

```text
default-src 'self';
script-src 'self' 'wasm-unsafe-eval';
style-src 'self' 'unsafe-inline';
manifest-src 'self';
worker-src 'self' blob:;
img-src 'self' data: blob: https://upload.wikimedia.org https://images.phylopic.org https://inaturalist-open-data.s3.amazonaws.com https://static.inaturalist.org;
connect-src 'self' https://api.inaturalist.org https://api.gbif.org https://en.wikipedia.org https://commons.wikimedia.org https://paleobiodb.org https://api.opentreeoflife.org https://gws.gplates.org https://api.phylopic.org https://macrostrat.org https://upload.wikimedia.org https://images.phylopic.org https://inaturalist-open-data.s3.amazonaws.com https://static.inaturalist.org;
```

---

## 5. Web-Only Features Retained & Placement in Mobile-First IA

| Existing Web Feature | Why Keep | Where It Lives in the Mobile-First PWA |
| :--- | :--- | :--- |
| **2D Deep-Time PaleoMap & 4,200→0 Ma Scrubber** (`PaleoMap.tsx`, `paleoOutlines.ts`, `geochronology.ts`) | Unique interactive view connecting evolution to continental drift and PBDB fossil localities. | `?sheet=paleomap` bottom sheet on mobile (launched from the era/map pill in `SpeciesSpotlightCard`); optional persistent side panel on wide desktop (`≥ 1100 px`). |
| **OTOL v3 Synthetic MRCA Verification** (`fetchOtolSyntheticMrca`) | Independent external verification against Open Tree of Life synthetic phylogeny. | Live verification badge inside `MrcaCompareModal` (`?sheet=compare`) once both taxa are selected. |
| **Canonical Sister-Clade Dichotomies** (`CANONICAL_SPLITS`) | Clear educational comparisons (Amniota, Sauria, Archosauria, Dinosauria). | Integrated section ("Major Evolutionary Forks") inside `JourneysScreen`, linking straight into `MrcaCompareModal` or `ExploreStage`. |
| **Taxonomic Level Matrix** (`LevelMatrixStage.tsx`) | Powerful rank-column browsing on wide screens. | Secondary `matrix` lens toggle inside `FieldGuideScreen` (`All Taxa`) shown on tablet/desktop (`≥ 900 px`). |
| **Offline CC0 SVG Silhouettes** (`taxonSilhouettes.ts`) | Instant zero-network, `CLS = 0` visual identity before photos load. | Default fallback layer inside `SpeciesImage` alongside domain gradient icon card. |
| **Security & Provenance Drawer** (`ProvenanceRecord` ring buffer) | Full transparency over external requests, cache hits, latencies, and licenses. | Combined into `?sheet=about` (**About, Legal & Provenance** sheet) accessible from the header/dock overflow menu. Contains MIT license, educational/no-warranty/wildlife-safety disclaimers, per-source attributions, and zero-tracking privacy note. |
| **URL Deep-Linking & `popstate` History** (`urlState.ts`) | Shareable links and native Android/iOS back-gesture support. | Upgraded `PwaRouteState` codec (`?mode=&taxon=&compare=&sheet=&journey=&step=&age=&period=&domain=&collection=`) with legacy `clade=` / underscore ID alias resolution. |

---

## 6. Proposed Mobile-First Navigation, Component Tree & Parallel Workstreams

### 6.1 Component Tree & Navigation Shell

```mermaid
flowchart TD
  App["App.tsx (Viewport 100dvh + safe-area insets)"]
  Ctrl["useCladeExplorerController.ts (state + URL popstate sync)"]
  App --> Ctrl
  App --> Dock["BottomModeDock.tsx (Explore | Journeys | Who's Closer? | Field Guide)"]
  App --> Explore["ExploreStage.tsx (?mode=explore)"]
  App --> Journeys["JourneysScreen.tsx (?mode=journeys)"]
  App --> Game["WhosCloserGameScreen.tsx (?mode=game)"]
  App --> FieldGuide["FieldGuideScreen.tsx (?mode=field-guide)"]

  Explore --> Spotlight["SpeciesSpotlightCard.tsx (Hero + ≥48px glass bar + attribution)"]
  Explore --> TourBanner["ActiveJourneyBanner.tsx (when tour active)"]
  Explore --> Crossroads["SpatialCrossroadsView.tsx (↑ Parent | ↓ Daughters | ↔ Sisters | ⏳ LUCA)"]

  App --> SearchSheet["SearchOverlaySheet.tsx (?sheet=search)"]
  App --> CompareSheet["MrcaCompareModal.tsx (?sheet=compare + OTOL v3 verify)"]
  App --> LineageSheet["LineageCladogramSheet.tsx (?sheet=lineage)"]
  App --> PaleoSheet["PaleoMapSheet.tsx (?sheet=paleomap)"]
  App --> AboutSheet["AboutProvenanceSheet.tsx (?sheet=about)"]

  FieldGuide --> MatrixLens["RankMatrixLens (≥900px, All Taxa)"]
```

### 6.2 Responsive Breakpoints & Back-Gesture Priority
- **Mobile (`< 768 px`):** Single-column full-bleed `ExploreStage`, floating bottom `BottomModeDock` with `env(safe-area-inset-bottom)`, bottom/full-screen modal sheets, `≥ 48 px` touch targets.
- **Tablet (`768–1099 px`):** Centered max-width container (`720–960 px`), 2–3 column Field Guide grid, optional `RankMatrixLens` at `≥ 900 px`.
- **Desktop (`≥ 1100 px`):** Dock adapts into a compact left navigation rail; `ExploreStage` optionally pairs with an inline `PaleoMap` side panel.
- **Back-gesture / `Escape` priority stack:**
  1. Close active overlay sheet (`compare` → `search` → `lineage` → `paleomap` → `about`)
  2. Return to `explore` mode if on `journeys` / `game` / `field-guide`
  3. Pop `navigationHistory` trail (max 25 taxa)
  4. Defer to browser history (`popstate`)

### 6.3 Phase 1 `/teamwork` Workstreams (Strictly Non-Overlapping File Ownership)

All 5 workstreams build against the frozen Phase 0 contract files (`src/domain/contracts.ts`, `src/domain/routeContracts.ts`, `src/services/contracts.ts`):

1. **`WS-1` — Seed Datasets & Discovery Content**
   - Owns: `src/data/seedTaxa/**`, `src/data/discoveryContent.ts`, `tests/discoveryContent.test.ts`
2. **`WS-2` — Taxonomy Engine, Extinction Propagation & Invariant Tests**
   - Owns: `src/domain/extinctionInference.ts`, `src/domain/taxonomyDatabase.ts`, `tests/taxonomyDatabase.test.ts`
3. **`WS-3` — 13-Host Scientific Gateway & Online Taxonomy Repository**
   - Owns: `src/services/scientificApiClient.ts`, `src/services/onlineTaxonomyService.ts`, `src/services/thumbnailService.ts`, `tests/scientificApiClient.test.ts`
4. **`WS-4` — Design System, Common Badges & Core Explore UI**
   - Owns: `src/styles/mobileTheme.css`, `src/components/common/**`, `src/components/shell/**`, `src/components/explore/**`, `src/components/sheets/LineageCladogramSheet.tsx`
5. **`WS-5` — Discovery Modes, Modals, PaleoMap Sheet & URL-State Codec**
   - Owns: `src/domain/urlState.ts`, `src/components/journeys/**`, `src/components/game/**`, `src/components/fieldguide/**`, `src/components/modals/**`, `src/components/sheets/PaleoMapSheet.tsx`, `src/components/sheets/AboutProvenanceSheet.tsx`, `tests/urlState.test.ts`
6. **Milestone 2 Seam Integration (Sequential after WS-1..WS-5):**
   - Owns: `src/state/useCladeExplorerController.ts`, `src/App.tsx`, `index.html`, `tests/seedIntegrity.test.ts`, `tests/reactRender.test.ts` — wires all workstreams together, updates `index.html` CSP to the 13-host policy, removes superseded legacy views, and verifies `npm run verify`.
