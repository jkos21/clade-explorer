/**
 * Shared Domain Type Contracts — Mobile-First PWA Convergence (Phase 0 Lock)
 *
 * Type-only stubs defining the unified taxon model, discovery models, and
 * taxonomy engine interface. No runtime implementations or TypeScript enums
 * are permitted here (Node --experimental-strip-types compatibility).
 */

import type { StratigraphicInterval } from '../types/lineage.ts';

export type DomainId =
  | 'ANIMAL'
  | 'PLANT'
  | 'FUNGI'
  | 'BACTERIA'
  | 'ARCHAEA'
  | 'PROTIST'
  | 'ROOT';

export type TaxonRankId =
  | 'root'
  | 'domain'
  | 'supergroup'
  | 'kingdom'
  | 'superphylum'
  | 'phylum'
  | 'subphylum'
  | 'superdivision'
  | 'superclass'
  | 'class'
  | 'subclass'
  | 'infraclass'
  | 'magnorder'
  | 'clade'
  | 'superorder'
  | 'order'
  | 'suborder'
  | 'infraorder'
  | 'parvorder'
  | 'superfamily'
  | 'family'
  | 'subfamily'
  | 'tribe'
  | 'genus'
  | 'species'
  | 'subspecies';

export type TaxonMediaSource =
  | 'WikimediaCommons'
  | 'Wikipedia'
  | 'iNaturalist'
  | 'PhyloPic'
  | 'CuratedSilhouette'
  | 'EditorialReconstruction';

export interface TaxonMediaAttribution {
  readonly imageUrl: string;
  readonly source: TaxonMediaSource;
  readonly license: string;
  readonly attribution: string;
  readonly sourcePageUrl?: string;
  readonly isSilhouette?: boolean;
  readonly objectPosition?: string;
  readonly heroObjectPosition?: string;
}

export interface TaxonGalleryMediaItem extends TaxonMediaAttribution {
  readonly id: string;
  readonly fullImageUrl?: string;
  readonly caption?: string;
  readonly representativeTaxon?: {
    readonly id?: string;
    readonly scientificName: string;
    readonly commonName?: string | null;
    readonly isExtinct?: boolean;
  };
}

export type TaxonStratigraphy = StratigraphicInterval;

export interface TaxonEnrichmentMetadata {
  readonly wikiExtract?: string;
  readonly wikiShortDescription?: string;
  readonly wikipediaUrl?: string;
  readonly inatId?: number;
  readonly inatObservationCount?: number;
  readonly gbifKey?: number;
  readonly gbifDescendantCount?: number;
  readonly gbifThreatStatuses?: readonly string[];
  readonly gbifHabitats?: readonly string[];
  readonly pbdbOccurrenceCount?: number;
  readonly pbdbChildTaxaCount?: number;
  readonly pbdbEarlyInterval?: string;
  readonly pbdbLateInterval?: string;
}

export interface TaxonNode {
  readonly id: string;
  readonly scientificName: string;
  readonly commonName: string | null;
  readonly domain: DomainId;
  readonly rank: TaxonRankId;
  readonly isExtinct: boolean;
  readonly extinctionTime: string | null;
  readonly temporalRange: string;
  readonly geologicalPeriod: string;
  readonly synapomorphy: string;
  readonly description: string;
  readonly habitat: string;
  readonly dietOrMetabolism: string;
  readonly imageUrl: string | null;
  readonly media?: TaxonMediaAttribution;
  readonly parentId: string | null;
  readonly childrenIds: readonly string[];
  readonly ancestorPathIds: readonly string[];
  readonly fossilOrDiscoveryLocation: string | null;
  readonly stratigraphy?: TaxonStratigraphy;
  readonly pbdbTaxonNo?: number;
  readonly ottId?: number;
  readonly enrichment?: TaxonEnrichmentMetadata;
}

export interface AncestryStep {
  readonly taxon: TaxonNode;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly isRoot: boolean;
  readonly isTarget: boolean;
  readonly divergenceAge: string;
}

export interface MrcaComparisonResult {
  readonly taxonA: TaxonNode;
  readonly taxonB: TaxonNode;
  readonly mrca: TaxonNode;
  readonly sharedPathFromLuca: readonly TaxonNode[];
  readonly branchToA: readonly TaxonNode[];
  readonly branchToB: readonly TaxonNode[];
}

export interface AbsorptionReport {
  readonly newlyAbsorbedCount: number;
  readonly updatedCacheCount: number;
  readonly totalUnseededAbsorbedCount: number;
  readonly recentUnseededNames: readonly string[];
  readonly seedRebuildRecommended: boolean;
}

export type AppMode = 'explore' | 'journeys' | 'game' | 'field-guide';

export type FieldGuideCollectionTab =
  | 'discovered'
  | 'bookmarked'
  | 'milestones'
  | 'all';

export interface JourneyStop {
  readonly taxonId: string;
  readonly title: string;
  readonly narrative: string;
  readonly highlightQuestion?: string;
}

export interface EvolutionaryJourney {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly eraSpan: string;
  readonly domain: DomainId;
  readonly heroTaxonId: string;
  readonly stops: readonly JourneyStop[];
}

export interface EvolutionaryLeap {
  readonly id: string;
  readonly title: string;
  readonly cladeId: string;
  readonly timeAgo: string;
  readonly geologicalEra: string;
  readonly summary: string;
  readonly impactOnLife: string;
  readonly domain: DomainId;
}

export interface WhosCloserChallenge {
  readonly id: string;
  readonly promptTitle: string;
  readonly anchorTaxonId: string;
  readonly candidateAId: string;
  readonly candidateBId: string;
  readonly closerCandidateId: string;
  readonly mrcaWithCloserId: string;
  readonly mrcaWithFartherId: string;
  readonly funFactExplanation: string;
}

export interface WhosCloserGameState {
  readonly currentChallengeIndex: number;
  readonly selectedCandidateId: string | null;
  readonly score: number;
  readonly streak: number;
  readonly totalAnswered: number;
}

export interface CladeExplorerFilter {
  readonly domain: DomainId | null;
  readonly extinctOnly: boolean | null;
  readonly bookmarkedOnly: boolean;
}

export interface ExtinctionInferenceInput {
  readonly scientificName: string;
  readonly commonName?: string | null;
  readonly explicitExtinct?: boolean;
  readonly parentId?: string | null;
  readonly ancestorPathIds?: readonly string[];
  readonly hierarchyNames?: readonly string[];
  readonly description?: string | null;
}

export interface TaxonomyDatabaseContract {
  getTaxonById(id: string): TaxonNode | null;
  findSeedByScientificName(scientificName: string): TaxonNode | null;
  findTaxonByScientificName(scientificName: string): TaxonNode | null;
  getAllTaxa(): readonly TaxonNode[];
  getFeaturedTaxa(): readonly TaxonNode[];
  getParentTaxon(taxonId: string): TaxonNode | null;
  getChildren(taxonId: string): readonly TaxonNode[];
  getSisterTaxa(taxonId: string): readonly TaxonNode[];
  getAncestryToLuca(taxonId: string): readonly AncestryStep[];
  computeMrcaComparison(
    taxonAId: string,
    taxonBId: string,
  ): MrcaComparisonResult | null;
  searchTypeahead(query: string, limit?: number): readonly TaxonNode[];
  searchAllLocal(query: string): readonly TaxonNode[];
  rankAndSortResults(
    query: string,
    candidates: readonly TaxonNode[],
  ): readonly TaxonNode[];
  inferIsExtinct(input: ExtinctionInferenceInput): boolean;
  normalizeTaxonExtinction(
    taxon: TaxonNode,
    hierarchyNames?: readonly string[],
  ): TaxonNode;
  absorbTaxa(
    taxa: readonly TaxonNode[],
    query?: string | null,
  ): AbsorptionReport;
  isAbsorbedTaxon(taxonId: string): boolean;
  isNewlyDiscoveredInSession(taxonId: string): boolean;
  isPlaceholderImageUrl(url: string | null | undefined): boolean;
  updateTaxonImage(
    taxonId: string,
    imageUrl: string,
    media?: TaxonMediaAttribution,
  ): void;
  clearDynamicCacheForTesting(): void;
}
