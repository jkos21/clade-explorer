# Phylogenetic & Paleontological Domain Rules

## 1. Cladistic & Taxonomic Representation

1. **Monophyletic Clades vs. Paraphyletic Grades**:
    1. Explicitly label paraphyletic grades (e.g., basal "pelycosaurs" or "non-avian dinosaurs") vs. true monophyletic clades (`Synapsida`, `Therapsida`, `Archosauria`, `Theropoda`, `Aves`).
    1. Always preserve the evolutionary continuity showing that `Aves` (modern birds) are extant crown `Theropoda` -> `Coelurosauria` -> `Maniraptora`.
1. **Taxonomic Rank Windows**:
    1. Support both ranked Linnaean levels (`Superfamily`, `Family`, `Subfamily`, `Tribe`, `Genus`, `Species`) and unranked phylogenetic clades (`Amniota`, `Synapsida`, `Sauropsida`, `Archosauria`, `Coelurosauria`).
    1. When displaying a family window (such as `Tyrannosauridae`), group genera by subfamily (`Tyrannosaurinae` vs. `Albertosaurinae`) so immediate cousin relationships are visually obvious.

## 2. Temporal & Paleogeographic Consistency

1. **Millions of Years Ago (`Ma`) Convention**:
    1. Store all geological ages as positive floating-point numbers in `Ma` (`earlyAgeMa >= lateAgeMa >= 0`, e.g., *Tyrannosaurus rex*: `earlyAgeMa: 68.0`, `lateAgeMa: 66.0`).
    1. Map every age interval to its official International Commission on Stratigraphy (ICS) Era, Period, Epoch, and Stage (e.g., `Mesozoic` -> `Cretaceous` -> `Late Cretaceous` -> `Maastrichtian`).
1. **Paleocoordinates vs. Modern Coordinates**:
    1. When rendering fossil occurrences on a paleogeographic globe or map reconstructed at age $T\text{ Ma}$, plot `paleolat` and `paleolng` (from PBDB `show=paleoloc`), NOT modern `lat`/`lng`, so fossils align with reconstructed continents (such as *Laramidia*).
