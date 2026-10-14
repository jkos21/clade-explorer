/**
 * Core Paleontological & Phylogenetic Domain Schema
 * Models "Slices", "Rank Windows", "Sister-Clade Dichotomies",
 * "Synapomorphy Innovation Badges", and "2D Paleogeographic Horizons".
 */

export type MainStageViewMode = 'windows' | 'tree' | 'splits' | 'map';

export type TaxonomicRank =
  | 'clade'
  | 'superclass'
  | 'class'
  | 'subclass'
  | 'infraclass'
  | 'superorder'
  | 'order'
  | 'suborder'
  | 'infraorder'
  | 'superfamily'
  | 'family'
  | 'subfamily'
  | 'tribe'
  | 'subtribe'
  | 'genus'
  | 'species';

export type DietCategory =
  | 'hypercarnivore'
  | 'carnivore'
  | 'piscivore'
  | 'insectivore'
  | 'omnivore'
  | 'herbivore'
  | 'filter-feeder'
  | 'varied';

export type GeologicalEra = 'Paleozoic' | 'Mesozoic' | 'Cenozoic';

export interface StratigraphicInterval {
  era: GeologicalEra;
  period: string;       // e.g. "Cretaceous", "Permian", "Triassic"
  epoch: string;        // e.g. "Late Cretaceous", "Lopingian"
  stage: string;        // e.g. "Maastrichtian", "Campanian"
  earlyAgeMa: number;   // First Appearance Datum (FAD) in Millions of Years Ago (e.g. 68.0)
  lateAgeMa: number;    // Last Appearance Datum (LAD) in Millions of Years Ago (e.g. 66.0)
  icsColorHex: string;  // Official International Commission on Stratigraphy hex color
}

/**
 * Borrowed from PhyLife's Synapomorphy Overlay concept:
 * Anchors a key anatomical/physiological innovation badge onto a clade branch.
 */
export interface EvolutionaryInnovation {
  id: string;
  name: string;
  category: 'anatomical' | 'physiological' | 'cranial' | 'locomotor';
  targetCladeId: string;
  ageMa: number;
  summary: string;
}

export interface CladeNode {
  id: string;
  scientificName: string;
  commonName: string;
  rank: TaxonomicRank;
  parentId: string | null;
  sisterCladeIds: string[];
  childIds: string[];
  extinct: boolean;
  isCrownGroup?: boolean;
  /** Diagnostic evolutionary traits (synapomorphies) that define this clade */
  diagnosticTraits: string[];
  diet: DietCategory;
  stratigraphy: StratigraphicInterval;
  paleogeographySummary: string;
  pbdbTaxonNo?: number;
  ottId?: number;
  phylopicUuid?: string;
}

/**
 * Represents a landmark evolutionary fork ("Sister-Clade Dichotomy"),
 * such as Amniota -> Synapsida vs. Sauropsida, or Sauria -> Archosauria vs. Lepidosauria.
 */
export interface SisterCladeSplit {
  id: string;
  title: string;
  parentCladeId: string;
  divergenceAgeMa: number;
  geologicalContext: string;
  leftBranch: {
    cladeId: string;
    label: string;
    keySynapomorphies: string[];
    representativeTaxa: string[];
    livingDescendants: string;
  };
  rightBranch: {
    cladeId: string;
    label: string;
    keySynapomorphies: string[];
    representativeTaxa: string[];
    livingDescendants: string;
  };
}

/**
 * Reconstructed fossil locality coordinate at the time of deposition (from PBDB `show=paleoloc`).
 */
export interface PaleoLocality {
  occurrenceId: string;
  taxonName: string;
  cladeId?: string;
  modernLat: number;
  modernLng: number;
  paleoLat: number;
  paleoLng: number;
  ageMa: number;
  formation?: string;
  paleoContinent?: string; // e.g., "Laramidia", "Gondwana", "Pangaea"
}

/**
 * Security & Observability Provenance Record for every scientific data fetch.
 */
export interface ProvenanceRecord {
  id: string;
  sourceApi: 'PBDB' | 'OpenTreeOfLife' | 'GPlates' | 'Macrostrat' | 'PhyloPic' | 'CanonicalSeed';
  requestUrl: string;
  timestampIso: string;
  latencyMs: number;
  fromCache: boolean;
  status: 'ok' | 'fallback' | 'error';
  license: string;
  notes?: string;
}
