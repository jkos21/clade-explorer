/**
 * Shared Scientific API Host Allowlist & Online Repository Contracts (Phase 0 Lock)
 *
 * Type-only stubs locking the 14 keyless, read-only HTTPS hosts and online
 * taxonomy/media pipeline contract. No runtime implementations permitted here.
 */

import type {
  TaxonMediaAttribution,
  TaxonNode,
} from '../domain/contracts.ts';

export type ScientificApiHost =
  | 'api.inaturalist.org'
  | 'api.gbif.org'
  | 'en.wikipedia.org'
  | 'commons.wikimedia.org'
  | 'paleobiodb.org'
  | 'api.opentreeoflife.org'
  | 'gws.gplates.org'
  | 'api.phylopic.org'
  | 'macrostrat.org';

export type ScientificMediaHost =
  | 'upload.wikimedia.org'
  | 'thumb.wikimedia.org'
  | 'images.phylopic.org'
  | 'inaturalist-open-data.s3.amazonaws.com'
  | 'static.inaturalist.org';

export type ScientificAllowedHost = ScientificApiHost | ScientificMediaHost;

export type ScientificSourceApi =
  | 'iNaturalist'
  | 'GBIF'
  | 'Wikipedia'
  | 'WikimediaCommons'
  | 'PBDB'
  | 'OpenTreeOfLife'
  | 'GPlates'
  | 'PhyloPic'
  | 'Macrostrat'
  | 'CanonicalSeed';

export interface ScientificProvenanceEntry {
  readonly id: string;
  readonly sourceApi: ScientificSourceApi;
  readonly requestUrl: string;
  readonly timestampIso: string;
  readonly latencyMs: number;
  readonly fromCache: boolean;
  readonly status: 'ok' | 'fallback' | 'error';
  readonly license: string;
  readonly notes?: string;
}

export interface AuditedFetchResult<T> {
  readonly data: T;
  readonly provenance: ScientificProvenanceEntry;
}

export interface ScientificHostAllowlistContract {
  readonly apiHosts: ReadonlySet<ScientificApiHost>;
  readonly mediaHosts: ReadonlySet<ScientificMediaHost>;
  readonly allAllowedHosts: ReadonlySet<ScientificAllowedHost>;
}

export interface ScientificApiClientContract {
  auditedFetch<T>(
    sourceApi: ScientificSourceApi,
    rawUrl: string,
    license: string,
    init?: RequestInit,
  ): Promise<AuditedFetchResult<T>>;
  getProvenanceLedger(): readonly ScientificProvenanceEntry[];
  clearCache(): void;
}

export interface OnlineTaxonResolutionResult {
  readonly resolvedTaxon: TaxonNode;
  readonly absorbedTaxa: readonly TaxonNode[];
  readonly media: TaxonMediaAttribution | null;
}

export interface OnlineMrcaVerificationResult {
  readonly mrcaName: string;
  readonly mrcaRank: string;
  readonly ottId?: number;
  readonly matchedLocalTaxonId?: string;
}

export interface OnlineTaxonomyRepositoryContract {
  isFullyResolved(taxonId: string): boolean;
  searchOnlineSpecies(
    query: string,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<readonly TaxonNode[]>;
  resolveTaxonDetails(
    taxon: TaxonNode,
    signal?: AbortSignal,
  ): Promise<OnlineTaxonResolutionResult>;
  fetchRepresentativeMedia(
    taxon: TaxonNode,
    signal?: AbortSignal,
  ): Promise<TaxonMediaAttribution | null>;
  fetchOtolSyntheticMrca(
    taxonA: TaxonNode,
    taxonB: TaxonNode,
    signal?: AbortSignal,
  ): Promise<OnlineMrcaVerificationResult | null>;
}
