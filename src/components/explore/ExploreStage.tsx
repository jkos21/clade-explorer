import type { ReactElement, ReactNode } from 'react';
import type { AncestryStep, TaxonNode } from '../../domain/contracts.ts';
import { taxonomyDatabase } from '../../domain/taxonomyDatabase.ts';
import { SpatialCrossroadsView } from './SpatialCrossroadsView.tsx';
import { SpeciesSpotlightCard } from './SpeciesSpotlightCard.tsx';

export interface ExploreStageProps {
  selectedTaxon: TaxonNode;
  parentTaxon: TaxonNode | null;
  directChildren: readonly TaxonNode[];
  sisterTaxa: readonly TaxonNode[];
  ancestrySteps: readonly AncestryStep[];
  isBookmarked: boolean;
  isLoadingDetails: boolean;
  canNavigateBack: boolean;
  navigationHistory: readonly TaxonNode[];
  /** Slot for ActiveJourneyBanner (injected by App.tsx so WS-4 does not import WS-5). */
  journeyBanner?: ReactNode;
  getChildCount?: (taxonId: string) => number;
  getChildNodes?: (taxonId: string) => readonly TaxonNode[];
  isCachedTaxon?: (taxonId: string) => boolean;
  onNavigateBack: () => void;
  onSelectFromHistory: (index: number) => void;
  onToggleBookmark: () => void;
  onOpenSearchSheet: () => void;
  onOpenCompareModal: () => void;
  onOpenLineageSheet: () => void;
  onOpenPaleoMapSheet?: () => void;
  onOpenAboutSheet?: () => void;
  onSelectRandomTaxon: () => void;
  onSelectTaxon: (taxon: TaxonNode) => void;
  onOpenCompareWith: (taxon: TaxonNode) => void;
}

export function ExploreStage(props: ExploreStageProps): ReactElement {
  const {
    selectedTaxon,
    parentTaxon,
    directChildren,
    sisterTaxa,
    ancestrySteps,
    isBookmarked,
    isLoadingDetails,
    canNavigateBack,
    navigationHistory,
    journeyBanner,
    getChildCount,
    getChildNodes,
    isCachedTaxon,
    onNavigateBack,
    onSelectFromHistory,
    onToggleBookmark,
    onOpenSearchSheet,
    onOpenCompareModal,
    onOpenLineageSheet,
    onOpenPaleoMapSheet,
    onOpenAboutSheet,
    onSelectRandomTaxon,
    onSelectTaxon,
    onOpenCompareWith,
  } = props;

  return (
    <div className="explore-stage" data-testid="explore_stage_list">
      <SpeciesSpotlightCard
        taxon={selectedTaxon}
        stepCountToLuca={Math.max(0, ancestrySteps.length - 1)}
        directChildrenCount={directChildren.length}
        isBookmarked={isBookmarked}
        isLoadingDetails={isLoadingDetails}
        canNavigateBack={canNavigateBack}
        navigationHistory={navigationHistory}
        onNavigateBack={onNavigateBack}
        onSelectFromHistory={onSelectFromHistory}
        onToggleBookmark={onToggleBookmark}
        onOpenSearchSheet={onOpenSearchSheet}
        onOpenCompareModal={onOpenCompareModal}
        onOpenLineageSheet={onOpenLineageSheet}
        onOpenPaleoMapSheet={onOpenPaleoMapSheet}
        onOpenAboutSheet={onOpenAboutSheet}
        onSelectRandomTaxon={onSelectRandomTaxon}
        onSelectTaxon={(taxonId) => {
          const node = taxonomyDatabase.getTaxonById(taxonId);
          if (node) onSelectTaxon(node);
        }}
      />

      {journeyBanner ? (
        <div className="explore-journey-slot" style={{ paddingInline: '16px' }}>
          {journeyBanner}
        </div>
      ) : null}

      <SpatialCrossroadsView
        selectedTaxon={selectedTaxon}
        parentTaxon={parentTaxon}
        directChildren={directChildren}
        sisterTaxa={sisterTaxa}
        ancestrySteps={ancestrySteps}
        isLoadingDetails={isLoadingDetails}
        getChildCount={getChildCount}
        getChildNodes={getChildNodes}
        isCachedTaxon={isCachedTaxon}
        onSelectTaxon={onSelectTaxon}
        onOpenLineageSheet={onOpenLineageSheet}
        onOpenPaleoMapSheet={onOpenPaleoMapSheet}
        onOpenCompareWith={onOpenCompareWith}
      />
    </div>
  );
}
