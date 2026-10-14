---
name: otol-phylopic-resolver
description: Resolves synthetic phylogenetic tree topologies, sister-clade relationships, and Most Recent Common Ancestors (MRCA) via Open Tree of Life API v3, and fetches CC0/CC-BY taxonomic silhouettes via PhyloPic API v2.
---

# Open Tree of Life (OToL) & PhyloPic Silhouette Resolver Skill

## When to use this skill

1. Use this skill when resolving how a clade (e.g., `Tyrannosauridae`) connects as a single node inside a broader parent tree (e.g., `Theropoda` or `Archosauria`) alongside its sibling clades.
1. Use this skill when computing the Most Recent Common Ancestor (`MRCA`) and induced subtree between two major lineages (e.g., `Synapsida` vs. `Sauropsida`).
1. Use this skill when enriching clade cards and tree nodes with organism silhouettes from PhyloPic API v2 (`https://api.phylopic.org`).

## Constraints

1. Always resolve scientific names to Open Tree Taxonomy IDs (`ott_id`) via `tnrs/match_names` before calling `tree_of_life/induced_subtree` or `tree_of_life/mrca`.
1. Always preserve license attribution (`licenseUrl`, `attribution`) returned by PhyloPic API v2 when displaying non-CC0 silhouettes.
1. Route all calls through `src/services/scientificApiClient.ts`.

## Step-by-Step Instructions

1. **Match Taxon Names to OTT IDs**:
    1. Send `POST https://api.opentreeoflife.org/v3/tnrs/match_names` with JSON body `{"names": ["Tyrannosauridae", "Allosauroidea", "Maniraptora"]}`.
    1. Extract `ott_id` for each matched taxon.
1. **Extract Induced Subtree for Sister-Clade Context**:
    1. Send `POST https://api.opentreeoflife.org/v3/tree_of_life/induced_subtree` with `{"ott_ids": [...]}` to retrieve the clean topological backbone connecting those clades.
1. **Resolve PhyloPic Silhouette**:
    1. Query `https://api.phylopic.org/nodes?filter_name=<scientific_name_lowercase>&embed_primaryImage=true`.
    1. Extract `_embedded.primaryImage._links.vectorFile.href` (or `rasterFiles`) and store the attribution in the node's `ProvenanceRecord`.
