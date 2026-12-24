/**
 * Shared Mobile-First Route, URL-State & Back-Stack Contracts (Phase 0 Lock)
 *
 * Type-only stubs defining query parameters, normalized route state, and
 * back-gesture resolution order. No runtime implementations permitted here.
 */

import type { GeologicalPeriodFilter } from '../types/lineage.ts';
import type {
  AppMode,
  DomainId,
  FieldGuideCollectionTab,
  TaxonNode,
} from './contracts.ts';

export type OverlaySheetId =
  | 'search'
  | 'compare'
  | 'lineage'
  | 'paleomap'
  | 'about';

export type FieldGuideViewLens = 'grid' | 'matrix';

export interface PwaUrlQueryParams {
  readonly mode?: string;
  readonly taxon?: string;
  /** Legacy web alias preserved for backward-compatible deep links. */
  readonly clade?: string;
  readonly compare?: string;
  readonly sheet?: string;
  readonly journey?: string;
  readonly step?: string;
  readonly age?: string;
  readonly period?: string;
  readonly domain?: string;
  readonly collection?: string;
  readonly lens?: string;
  readonly q?: string;
}

export interface PwaRouteState {
  readonly mode: AppMode;
  readonly selectedTaxonId: string;
  readonly compareTaxonId: string | null;
  readonly activeSheet: OverlaySheetId | null;
  readonly activeJourneyId: string | null;
  readonly activeJourneyStep: number;
  readonly scrubbedAgeMa: number | null;
  readonly periodFilter: GeologicalPeriodFilter;
  readonly domainFilter: DomainId | null;
  readonly fieldGuideTab: FieldGuideCollectionTab;
  readonly fieldGuideLens: FieldGuideViewLens;
}

export type BackNavigationAction =
  | { readonly type: 'close-sheet'; readonly closedSheet: OverlaySheetId }
  | { readonly type: 'return-to-explore' }
  | { readonly type: 'pop-taxon-history'; readonly targetTaxonId: string }
  | { readonly type: 'noop' };

export interface UrlStateCodecContract {
  resolveTaxonIdFromParam(
    rawParam: string,
    taxaById: Readonly<Record<string, TaxonNode>>,
  ): string | null;
  parseUrlSearch(
    rawSearch: string,
    taxaById: Readonly<Record<string, TaxonNode>>,
  ): Partial<PwaRouteState>;
  formatUrlSearch(state: PwaRouteState): string;
  resolveBackAction(
    activeSheet: OverlaySheetId | null,
    mode: AppMode,
    historyTrailIds: readonly string[],
  ): BackNavigationAction;
}
