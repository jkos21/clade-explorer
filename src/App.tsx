import { useRef, useState, type ReactElement, type TouchEvent } from 'react';
import { ExploreStage } from './components/explore/ExploreStage.tsx';
import { FieldGuideScreen } from './components/fieldguide/FieldGuideScreen.tsx';
import { WhosCloserGameScreen } from './components/game/WhosCloserGameScreen.tsx';
import { ActiveJourneyBanner } from './components/journeys/ActiveJourneyBanner.tsx';
import { JourneysScreen } from './components/journeys/JourneysScreen.tsx';
import { MrcaCompareModal } from './components/modals/MrcaCompareModal.tsx';
import { SearchOverlaySheet } from './components/modals/SearchOverlaySheet.tsx';
import { AboutProvenanceSheet } from './components/sheets/AboutProvenanceSheet.tsx';
import { LineageCladogramSheet } from './components/sheets/LineageCladogramSheet.tsx';
import { PaleoMapSheet } from './components/sheets/PaleoMapSheet.tsx';
import { BottomModeDock } from './components/shell/BottomModeDock.tsx';
import { refreshAppVersion } from './services/registerServiceWorker.ts';
import { useCladeExplorerController } from './state/useCladeExplorerController.ts';

const PULL_REFRESH_START_PX = 18;
const PULL_REFRESH_TRIGGER_PX = 56;
const PULL_REFRESH_MAX_PX = 96;

export function App(): ReactElement {
  const controller = useCladeExplorerController();
  const mainViewportRef = useRef<HTMLElement | null>(null);
  const pullStateRef = useRef<{ startX: number; startY: number; active: boolean }>({
    startX: 0,
    startY: 0,
    active: false,
  });
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshingApp, setIsRefreshingApp] = useState(false);

  const handleTouchStart = (event: TouchEvent<HTMLElement>): void => {
    if (controller.activeSheet !== null || isRefreshingApp) return;
    const viewport = mainViewportRef.current;
    if (!viewport || viewport.scrollTop > 0 || event.touches.length !== 1) {
      pullStateRef.current.active = false;
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target &&
      typeof target.closest === 'function' &&
      target.closest(
        'input, textarea, select, dialog, [data-section="sisters"], [data-gesture-ignore-pull="true"]',
      )
    ) {
      pullStateRef.current.active = false;
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    pullStateRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      active: true,
    };
  };

  const handleTouchMove = (event: TouchEvent<HTMLElement>): void => {
    if (!pullStateRef.current.active || isRefreshingApp) return;
    const viewport = mainViewportRef.current;
    const touch = event.touches[0];
    if (!viewport || !touch || viewport.scrollTop > 0) {
      pullStateRef.current.active = false;
      if (pullDistance !== 0) setPullDistance(0);
      return;
    }
    const dy = touch.clientY - pullStateRef.current.startY;
    const dx = touch.clientX - pullStateRef.current.startX;
    if (dy > PULL_REFRESH_START_PX && dy > Math.abs(dx) * 1.5) {
      const damped = Math.min(
        PULL_REFRESH_MAX_PX,
        Math.round((dy - PULL_REFRESH_START_PX) * 0.65),
      );
      setPullDistance(damped);
    } else if (pullDistance !== 0) {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = (): void => {
    if (!pullStateRef.current.active) return;
    pullStateRef.current.active = false;
    if (pullDistance >= PULL_REFRESH_TRIGGER_PX && !isRefreshingApp) {
      setIsRefreshingApp(true);
      setPullDistance(0);
      void refreshAppVersion();
      return;
    }
    if (pullDistance !== 0) {
      setPullDistance(0);
    }
  };

  const showDesktopInlinePaleoMap =
    controller.activeMode === 'explore' &&
    controller.isInlinePaleoMapOpen &&
    controller.activeSheet !== 'paleomap';

  const journeyBanner =
    controller.activeJourney !== null ? (
      <ActiveJourneyBanner
        journey={controller.activeJourney}
        stepIndex={controller.activeJourneyStepIndex}
        onPreviousStep={controller.previousJourneyStep}
        onNextStep={controller.nextJourneyStep}
        onExitJourney={controller.exitJourney}
      />
    ) : null;

  return (
    <div
      className={`app-shell${showDesktopInlinePaleoMap ? ' with-inline-paleomap' : ''}`}
      data-testid="app_shell"
    >
      <BottomModeDock
        activeMode={controller.activeMode}
        discoveredCount={controller.discoveredIds.size}
        streakCount={controller.gameState.streak}
        journeyCount={controller.journeys.length}
        onModeSelected={controller.setMode}
        onOpenAboutSheet={() => controller.openSheet('about')}
      />

      {(pullDistance > 0 || isRefreshingApp) && (
        <div
          className={`pull-refresh-pill${
            pullDistance >= PULL_REFRESH_TRIGGER_PX || isRefreshingApp ? ' is-ready' : ''
          }`}
          role="status"
          aria-live="polite"
          data-testid="pull_to_refresh_indicator"
        >
          {isRefreshingApp
            ? '↻ Checking for latest version…'
            : pullDistance >= PULL_REFRESH_TRIGGER_PX
              ? '↑ Release to refresh app'
              : '↓ Pull down to refresh'}
        </div>
      )}

      <main
        ref={mainViewportRef}
        className="app-main-viewport"
        id="main-viewport"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <div className="app-stage-container">
          {controller.activeMode === 'explore' && (
            <ExploreStage
              selectedTaxon={controller.selectedTaxon}
              parentTaxon={controller.parentTaxon}
              directChildren={controller.directChildren}
              sisterTaxa={controller.sisterTaxa}
              ancestrySteps={controller.ancestrySteps}
              isBookmarked={controller.isFocalBookmarked}
              isLoadingDetails={controller.isLoadingDetails}
              canNavigateBack={controller.canNavigateBack}
              navigationHistory={controller.navigationHistory}
              journeyBanner={journeyBanner}
              getChildCount={controller.getChildCount}
              getChildNodes={controller.getChildNodes}
              isCachedTaxon={controller.isCachedTaxon}
              onNavigateBack={controller.handleBackNavigation}
              onSelectFromHistory={controller.selectFromHistoryIndex}
              onToggleBookmark={controller.toggleFocalBookmark}
              onOpenSearchSheet={() => controller.openSheet('search')}
              onOpenCompareModal={() => controller.openCompareModal()}
              onOpenLineageSheet={() => controller.openSheet('lineage')}
              onOpenPaleoMapSheet={controller.openPaleoMapFromExplore}
              onOpenAboutSheet={() => controller.openSheet('about')}
              onSelectRandomTaxon={controller.selectRandomUndiscovered}
              onSelectTaxon={(taxon) => controller.selectTaxon(taxon)}
              onOpenCompareWith={(taxon) => controller.openCompareModal(taxon.id)}
            />
          )}

          {controller.activeMode === 'journeys' && (
            <JourneysScreen
              journeys={controller.journeys}
              leaps={controller.leaps}
              canonicalSplits={controller.canonicalSplits}
              activeJourney={controller.activeJourney}
              activeJourneyStepIndex={controller.activeJourneyStepIndex}
              resolveTaxon={controller.resolveTaxon}
              onStartJourney={controller.startJourney}
              onSelectLeapClade={controller.selectLeapClade}
              onCompareSplit={controller.openCompareWithPair}
              onExploreClade={(cladeId) => controller.selectTaxon(cladeId)}
            />
          )}

          {controller.activeMode === 'game' && (
            <WhosCloserGameScreen
              challenges={controller.challenges}
              currentChallengeIndex={controller.gameState.currentChallengeIndex}
              selectedCandidateId={controller.gameState.selectedCandidateId}
              score={controller.gameState.score}
              streak={controller.gameState.streak}
              totalAnswered={controller.gameState.totalAnswered}
              resolveTaxon={controller.resolveTaxon}
              onAnswerSelected={controller.answerGameChallenge}
              onNextChallenge={controller.nextGameChallenge}
              onInspectMrcaInComparator={(taxonA, taxonB) =>
                controller.openCompareWithPair(taxonA.id, taxonB.id)
              }
              onJumpToTaxon={(taxon) => controller.selectTaxon(taxon)}
              onOpenFreeComparator={() => controller.openCompareModal()}
            />
          )}

          {controller.activeMode === 'field-guide' && (
            <FieldGuideScreen
              discoveredIds={controller.discoveredIds}
              bookmarkedIds={controller.bookmarkedIds}
              leaps={controller.leaps}
              allTaxa={controller.allTaxa}
              activeTab={controller.routeState.fieldGuideTab}
              activeDomain={controller.routeState.domainFilter}
              activeLens={controller.routeState.fieldGuideLens}
              onTabChange={controller.setFieldGuideTab}
              onDomainChange={controller.setFieldGuideDomain}
              onLensChange={controller.setFieldGuideLens}
              onSelectTaxon={(taxon) => controller.selectTaxon(taxon)}
              onSelectRandomUndiscovered={controller.selectRandomUndiscovered}
            />
          )}
        </div>
      </main>

      {showDesktopInlinePaleoMap && (
        <aside
          className="app-paleomap-aside"
          aria-label="Paleogeographic Atlas Side Panel"
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '8px',
            }}
          >
            <button
              type="button"
              className="outline-action-btn"
              data-testid="expand_inline_paleomap_button"
              onClick={() => controller.openSheet('paleomap')}
            >
              Expand Atlas ⤢
            </button>
            <button
              type="button"
              className="outline-action-btn"
              data-testid="hide_inline_paleomap_button"
              onClick={controller.toggleInlinePaleoMap}
            >
              Hide Atlas ✕
            </button>
          </div>
          <PaleoMapSheet
            focalTaxon={controller.selectedTaxon}
            scrubbedAgeMa={controller.effectiveScrubbedAgeMa}
            periodFilter={controller.periodFilter}
            liveLocalities={controller.liveLocalities}
            descendantTaxonIds={controller.descendantTaxonIds}
            showContemporaries={controller.showContemporaries}
            gplatesLandPolygons={controller.gplatesLandPolygons}
            gplatesLandPaths={controller.gplatesLandPaths}
            gplatesSvgPaths={controller.gplatesSvgPaths}
            gplatesReconstructedPoints={controller.gplatesReconstructedPoints}
            gplatesAgeMa={controller.gplatesAgeMa}
            macrostratInterval={controller.macrostratInterval}
            isLoadingPbdb={controller.isLoadingPbdb}
            isLoadingGplates={controller.isLoadingGplates}
            isInlinePanel={true}
            onScrubAgeChange={controller.setScrubbedAgeMa}
            onPeriodFilterChange={controller.setPeriodFilter}
            onToggleContemporaries={controller.toggleShowContemporaries}
            onScrubInteractionChange={controller.setAtlasScrubbing}
            onFetchPbdbLocalities={controller.fetchPbdbLocalitiesForFocal}
            onFetchGplatesCoastlines={controller.fetchGplatesCoastlinesForAge}
            onSelectLocality={controller.selectLocality}
            onDismiss={controller.toggleInlinePaleoMap}
          />
        </aside>
      )}

      {controller.activeSheet === 'search' && (
        <SearchOverlaySheet
          searchQuery={controller.searchQuery}
          onSearchQueryChanged={controller.setSearchQuery}
          typeaheadResults={controller.typeaheadResults}
          allSearchResults={controller.allSearchResults}
          onlineSearchResults={controller.onlineSearchResults}
          showAllResultsModal={controller.showAllResultsModal}
          onOpenShowAllResults={controller.openShowAllResults}
          onDismissShowAllResults={controller.dismissShowAllResults}
          isSearchingOnline={controller.isSearchingOnline}
          selectedDomainFilter={controller.searchDomainFilter}
          filterExtinctOnly={controller.searchExtinctFilter}
          filterBookmarkedOnly={controller.searchBookmarkedOnly}
          bookmarkedCount={controller.bookmarkedIds.size}
          featuredTaxa={controller.featuredTaxa}
          selectedTaxonId={controller.selectedTaxon.id}
          isAbsorbedTaxon={controller.isAbsorbedTaxon}
          isNewlyDiscovered={controller.isNewlyDiscoveredInSession}
          onSelectDomainFilter={controller.setSearchDomainFilter}
          onSelectExtinctFilter={controller.setSearchExtinctFilter}
          onToggleBookmarkedFilter={controller.toggleSearchBookmarkedFilter}
          onClearAllFilters={controller.clearSearchFilters}
          onSelectTaxon={(taxon) => controller.selectTaxon(taxon)}
          onDismiss={controller.dismissSheet}
        />
      )}

      {controller.activeSheet === 'compare' && (
        <MrcaCompareModal
          comparison={controller.mrcaComparison}
          focalTaxon={controller.selectedTaxon}
          compareSearchQuery={controller.compareSearchQuery}
          compareSearchResults={controller.compareSearchResults}
          isSearchingCompareOnline={controller.isSearchingCompareOnline}
          isResolvingCompareTarget={controller.isResolvingCompareTarget}
          otolVerification={controller.otolVerification}
          isVerifyingOtol={controller.isVerifyingOtol}
          onVerifyOtol={controller.verifyOtolMrca}
          onCompareSearchQueryChange={controller.setCompareSearchQuery}
          onSelectCompareTarget={controller.selectCompareTarget}
          onSwapComparedTaxa={controller.swapComparedTaxa}
          onJumpToTaxon={(taxon) => controller.selectTaxon(taxon)}
          onDismiss={controller.dismissSheet}
        />
      )}

      {controller.activeSheet === 'lineage' && (
        <LineageCladogramSheet
          selectedTaxon={controller.selectedTaxon}
          ancestrySteps={controller.ancestrySteps}
          onSelectTaxon={(taxon) => controller.selectTaxon(taxon)}
          onDismiss={controller.dismissSheet}
        />
      )}

      {controller.activeSheet === 'paleomap' && (
        <PaleoMapSheet
          focalTaxon={controller.selectedTaxon}
          scrubbedAgeMa={controller.effectiveScrubbedAgeMa}
          periodFilter={controller.periodFilter}
          liveLocalities={controller.liveLocalities}
          descendantTaxonIds={controller.descendantTaxonIds}
          showContemporaries={controller.showContemporaries}
          gplatesLandPolygons={controller.gplatesLandPolygons}
          gplatesLandPaths={controller.gplatesLandPaths}
          gplatesSvgPaths={controller.gplatesSvgPaths}
          gplatesReconstructedPoints={controller.gplatesReconstructedPoints}
          gplatesAgeMa={controller.gplatesAgeMa}
          macrostratInterval={controller.macrostratInterval}
          isLoadingPbdb={controller.isLoadingPbdb}
          isLoadingGplates={controller.isLoadingGplates}
          isInlinePanel={false}
          onScrubAgeChange={controller.setScrubbedAgeMa}
          onPeriodFilterChange={controller.setPeriodFilter}
          onToggleContemporaries={controller.toggleShowContemporaries}
          onScrubInteractionChange={controller.setAtlasScrubbing}
          onFetchPbdbLocalities={controller.fetchPbdbLocalitiesForFocal}
          onFetchGplatesCoastlines={controller.fetchGplatesCoastlinesForAge}
          onSelectLocality={controller.selectLocality}
          onDismiss={controller.dismissSheet}
        />
      )}

      {controller.activeSheet === 'about' && (
        <AboutProvenanceSheet
          provenanceLedger={controller.provenanceLedger}
          allowedHosts={controller.allowedHosts}
          seedTaxonCount={controller.seedTaxonCount}
          absorbedTaxonCount={controller.absorbedTaxonCount}
          onRefreshApp={() => {
            void refreshAppVersion();
          }}
          onClearCache={controller.clearLocalCache}
          onDismiss={controller.dismissSheet}
        />
      )}
    </div>
  );
}
