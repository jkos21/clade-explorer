---
name: pbdb-paleo-query
description: Queries the Paleobiology Database (PBDB) Data Service v1.2 API to retrieve fossil taxonomic hierarchies, rank windows (family, subfamily, genus, species), stratigraphic age bounds in Ma, ecological traits, and reconstructed fossil paleocoordinates.
---

# Paleobiology Database (PBDB) Data Service v1.2 Skill

## When to use this skill

1. Use this skill when expanding a taxonomic family, subfamily, tribe, or genus (e.g., `Tyrannosauridae` or `Tyrannosaurus`) to populate Rank Windows with child taxa.
1. Use this skill when retrieving stratigraphic age ranges (`early_age`, `late_age` in `Ma`) and ecological metadata (diet, motility, life habit) for extinct clades.
1. Use this skill when fetching fossil occurrence paleocoordinates (`paleolat`, `paleolng`) to plot on the synchronized paleogeographic map.

## Constraints

1. Route all runtime HTTP calls through `src/services/scientificApiClient.ts` (`fetchPbdbTaxa` and `fetchPbdbOccurrences`).
1. Always request JSON format (`taxa/list.json`, `occs/list.json`, `intervals/list.json`) from `https://paleobiodb.org/data1.2/`.
1. Always include `show=paleoloc` when querying occurrences so PBDB returns plate-reconstructed `paleolat` and `paleolng` coordinates corresponding to the fossil's geological age.

## Step-by-Step Instructions

1. **Fetch a Clade Hierarchy ("Rank Window" Children)**:
    1. Query `https://paleobiodb.org/data1.2/taxa/list.json?name=<TaxonName>&rel=all_children&show=attr,app,size,class,ecotaph&vocab=pbdb`.
    1. Map `rank` (`superfamily`, `family`, `subfamily`, `tribe`, `genus`, `species`), `firstapp_max_ma` (`earlyAgeMa`), `lastapp_min_ma` (`lateAgeMa`), `diet`, and `parent_no` into `CladeNode` objects defined in `src/types/lineage.ts`.
1. **Fetch Fossil Occurrences with Reconstructed Paleocoordinates**:
    1. Query `https://paleobiodb.org/data1.2/occs/list.json?base_name=<TaxonName>&show=coords,paleoloc,time,strat&limit=200&vocab=pbdb`.
    1. Extract `paleolat`, `paleolng`, `early_interval`, `max_ma`, `min_ma`, and `formation` into `PaleoLocality` records.
1. **Handle Errors and Offline Fallback**:
    1. If PBDB returns HTTP 4xx/5xx or times out after `8000ms`, return the cached slice or fallback to `src/data/canonicalSplits.ts` and record the error in `ProvenanceRecord`.
