---
name: gplates-paleogeography
description: Queries the GPlates Web Service and Macrostrat v2 API to reconstruct Earth continental coastlines, tectonic plate polygons (GeoJSON), and chronostratigraphic intervals for any geological timestamp in Millions of Years Ago (Ma).
---

# GPlates Paleogeography & Macrostrat Timescale Skill

## When to use this skill

1. Use this skill when synchronizing the Earth map/globe to a selected clade's geological midpoint age (e.g., `67 Ma` Maastrichtian for *Tyrannosaurus rex* or `255 Ma` Wuchiapingian for late Permian *Therapsida*).
1. Use this skill when fetching GeoJSON continental coastlines or static tectonic plate polygons from the GPlates Web Service (`https://gws.gplates.org`).
1. Use this skill when resolving International Commission on Stratigraphy (ICS) stage boundaries and official hex colors from Macrostrat (`https://macrostrat.org/api/v2/defs/intervals`).

## Constraints

1. Snap requested ages to `1 Ma` integer increments (clamped to `0..750 Ma` for the `MERDITH2021` tectonic model) so GeoJSON payloads cache deterministically in IndexedDB.
1. Route all requests through `src/services/scientificApiClient.ts` to preserve CSP compliance and provenance logging.
1. Render fossil markers using PBDB `paleolat`/`paleolng` coordinates rather than modern GPS coordinates so fossils sit accurately on reconstructed paleo-continents (such as *Laramidia* or *Pangaea*).

## Step-by-Step Instructions

1. **Fetch Reconstructed Continental Coastlines (GeoJSON)**:
    1. Round the target age `ageMa` to the nearest integer `t = Math.round(ageMa)`.
    1. Request `https://gws.gplates.org/reconstruct/coastlines/?time=${t}&model=MERDITH2021`.
    1. Validate that the returned payload is a valid GeoJSON `FeatureCollection` before passing it to the 2D/3D canvas renderer.
1. **Fetch Chronostratigraphic Stage Metadata**:
    1. Query `https://macrostrat.org/api/v2/defs/intervals?age=${ageMa}` to retrieve the matching ICS Eon, Era, Period, Epoch, Stage, and official stratigraphic hex color (`color`).
1. **Verify Overlay Alignment**:
    1. Confirm that both the GPlates coastline GeoJSON and PBDB `PaleoLocality` points use standard WGS84-compatible longitude `[-180, 180]` and latitude `[-90, 90]` projections.
