/**
 * Core Paleontological & Phylogenetic Domain Schema
 * Supports zooming from LUCA (4,200 Ma) to extant species (0 Ma),
 * inspecting Ancestors, Near Neighbors (Sister Taxa & Cousins), and Descendants,
 * and filtering by Time/Period, Taxonomic Level, and Specific Name.
 */

export type MainStageViewMode = 'zoom' | 'windows' | 'map' | 'splits';

export type TaxonomicRank =
  | 'root'
  | 'domain'
  | 'kingdom'
  | 'phylum'
  | 'subphylum'
  | 'superclass'
  | 'class'
  | 'clade'
  | 'superorder'
  | 'order'
  | 'suborder'
  | 'infraorder'
  | 'superfamily'
  | 'family'
  | 'subfamily'
  | 'tribe'
  | 'genus'
  | 'species';

export type RankFilterGroup =
  | 'all'
  | 'root_domain'
  | 'phylum_class'
  | 'clade_order'
  | 'family_subfamily'
  | 'genus'
  | 'species';

export type DietCategory =
  | 'autotroph'
  | 'filter-feeder'
  | 'detritivore'
  | 'insectivore'
  | 'piscivore'
  | 'carnivore'
  | 'hypercarnivore'
  | 'herbivore'
  | 'omnivore'
  | 'varied';

export type GeologicalEra =
  | 'Precambrian'
  | 'Paleozoic'
  | 'Mesozoic'
  | 'Cenozoic';

export type GeologicalPeriodFilter =
  | 'all'
  | 'Precambrian'
  | 'Cambrian'
  | 'Ordovician-Silurian'
  | 'Devonian'
  | 'Carboniferous'
  | 'Permian'
  | 'Triassic'
  | 'Jurassic'
  | 'Cretaceous'
  | 'Paleogene-Neogene'
  | 'Quaternary-Modern';

export interface StratigraphicInterval {
  era: GeologicalEra;
  period: string;       // e.g. "Archean", "Cambrian", "Permian", "Triassic", "Jurassic", "Cretaceous", "Quaternary"
  epoch: string;        // e.g. "Late Cretaceous", "Early Permian", "Holocene"
  stage: string;        // e.g. "Maastrichtian", "Campanian", "Famennian"
  earlyAgeMa: number;   // First Appearance Datum (FAD) in Millions of Years Ago (e.g. 4200.0 or 68.0)
  lateAgeMa: number;    // Last Appearance Datum (LAD) in Millions of Years Ago (e.g. 66.0 or 0.0)
  icsColorHex: string;  // Official International Commission on Stratigraphy hex color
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
  /** Key anatomical/evolutionary traits (synapomorphies) */
  diagnosticTraits: string[];
  diet: DietCategory;
  stratigraphy: StratigraphicInterval;
  paleogeographySummary: string;
  /** Optional curated preset metadata if this taxon is one of the ~28 Earth History presets */
  presetCategory?:
    | 'Origin & Precambrian'
    | 'Early Paleozoic (Cambrian–Devonian)'
    | 'Carboniferous & Permian'
    | 'Triassic Period'
    | 'Jurassic Period'
    | 'Cretaceous Period'
    | 'Cenozoic & Modern Extant';
  presetLabel?: string;
  pbdbTaxonNo?: number;
  ottId?: number;
  /** Optional pre-seeded open-license thumbnail (CC0 / CC-BY / Public Domain) */
  thumbnail?: TaxonMediaThumbnail;
}

export interface TaxonMediaThumbnail {
  imageUrl: string;
  source: 'WikimediaCommons' | 'PhyloPic' | 'CuratedSilhouette';
  license: string;
  attribution: string;
  pageUrl?: string;
  isSilhouette?: boolean;
}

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
  paleoContinent?: string;
}

export interface ProvenanceRecord {
  id: string;
  sourceApi:
    | 'PBDB'
    | 'OpenTreeOfLife'
    | 'GPlates'
    | 'Macrostrat'
    | 'PhyloPic'
    | 'Wikimedia'
    | 'CanonicalSeed';
  requestUrl: string;
  timestampIso: string;
  latencyMs: number;
  fromCache: boolean;
  status: 'ok' | 'fallback' | 'error';
  license: string;
  notes?: string;
}

export interface ExplorerState {
  activeView: MainStageViewMode;
  selectedCladeId: string;
  compareCladeId: string;
  nameQuery: string;
  periodFilter: GeologicalPeriodFilter;
  scrubbedAgeMa: number;
  activeSplitId: string;
  liveLocalities: PaleoLocality[];
  gplatesSvgPaths: string[];
  gplatesAgeMa: number | null;
  focalSilhouette: { imageUrl: string; attribution: string } | null;
  showSecurityDrawer: boolean;
  statusMessage: string | null;
}
