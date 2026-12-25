---
name: otol-phylopic-resolver
description: Resolves synthetic phylogenetic tree topologies, sister-clade relationships, and Most Recent Common Ancestors (MRCA) via Open Tree of Life API v3, and resolves open-license taxonomic thumbnails and silhouettes via Wikimedia Commons batch pageimages, PhyloPic API v2, and offline CC0 SVG archetypes.
---

# Open Tree of Life (OToL), Wikimedia Commons & PhyloPic Taxon Media Resolver Skill

## When to use this skill

1. Use this skill when resolving how a clade (e.g., `Tyrannosauridae`) connects as a single node inside a broader parent tree (e.g., `Theropoda` or `Archosauria`) alongside its sibling clades.
1. Use this skill when computing the Most Recent Common Ancestor (`MRCA`) and induced subtree between two major lineages (e.g., `Synapsida` vs. `Sauropsida`).
1. Use this skill when enriching species, genus, family, and clade tiles with open-license thumbnails (`WikimediaCommons` CC/PD $\rightarrow$ `PhyloPic` CC0/CC-BY $\rightarrow$ offline CC0 SVG silhouettes in `src/data/taxonSilhouettes.ts`).

## Constraints

1. Always resolve scientific names to Open Tree Taxonomy IDs (`ott_id`) via `tnrs/match_names` before calling `tree_of_life/induced_subtree` or `tree_of_life/mrca`.
1. Always preserve license attribution (`licenseUrl`, `attribution`) returned by PhyloPic API v2 when displaying non-CC0 silhouettes.
1. Route all calls through `src/services/scientificApiClient.ts`.
1. Always canonicalize Wikimedia thumbnail URLs through `normalizeWikimediaImageUrl` (rewriting `https://thumb.wikimedia.org/` → `https://upload.wikimedia.org/`, `/800px-` → `/500px-`, and stripping `?utm_source=...` query params) so every runtime `<img>` satisfies both `index.html` and CloudFront HTTP CSP headers.
1. Request only free-license media (`pilicense=free` on MediaWiki `pageimages`, `default_photo.license_code != null` on iNaturalist).

## Step-by-Step Instructions

1. **Match Taxon Names to OTT IDs**:
    1. Send `POST https://api.opentreeoflife.org/v3/tnrs/match_names` with JSON body `{"names": ["Tyrannosauridae", "Allosauroidea", "Maniraptora"]}`.
    1. Extract `ott_id` for each matched taxon.
1. **Extract Induced Subtree for Sister-Clade Context**:
    1. Send `POST https://api.opentreeoflife.org/v3/tree_of_life/induced_subtree` with `{"ott_ids": [...]}` to retrieve the clean topological backbone connecting those clades.
1. **Batch-Resolve Open-License Taxon Thumbnails (Wikimedia Action API)**:
    1. Normalize scientific names with `cleanTaxonQueryName()` (stripping parenthetical notes like `"Denisova hominin (Homo sp. Altai)"`) and check `WIKI_TITLE_OVERRIDES` for exact Wikipedia article titles.
    1. Query up to 50 titles in a single HTTP request via `https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=free&titles=<pipe_separated_titles>&redirects=1&format=json&formatversion=2&origin=*` (use only standard pre-warmed Wikimedia widths such as `250` or `500`—non-standard steps like `160` trigger HTTP `429`).
    1. Map `query.redirects` and `query.normalized` back to requested node IDs, canonicalize URLs via `normalizeWikimediaImageUrl`, and persist hits in `localStorage` (`clade_explorer_thumbnails_v3`).
    1. For individual misses, avoid `/api/rest_v1/page/summary/{title}` (returns HTTP `404` console errors on missing titles); query MediaWiki Action API single-page `prop=pageimages&pilicense=free&formatversion=2&origin=*` (HTTP `200` with `missing: true`), then iNaturalist `/v1/taxa?q=<name>&per_page=3` filtering strictly on `default_photo.license_code != null`, then PhyloPic v2.
1. **Resolve PhyloPic Silhouette**:
    1. First fetch the current integer `build` from `https://api.phylopic.org` (cached for the session), then query `https://api.phylopic.org/nodes?build=<N>&filter_name=<scientific_name_lowercase>&page=0&embed_items=true&embed_primaryImage=true`.
    1. Extract `_embedded.primaryImage._links.vectorFile.href` (or `rasterFiles`) and store the attribution in the node's `ProvenanceRecord`.
1. **Offline CC0 SVG Archetype Fallback**:
    1. Always render `getOfflineFallbackThumbnail(node, ancestorIds)` from `src/data/taxonSilhouettes.ts` synchronously on initial paint and on `img.onerror` so every tile has a zero-latency visual representation.
