import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CANONICAL_SPLITS, SEED_PALEO_LOCALITIES } from '../data/canonicalSplits.ts';
import {
  EVOLUTIONARY_JOURNEYS,
  EVOLUTIONARY_LEAPS,
  WHOS_CLOSER_CHALLENGES,
  getJourneyById,
} from '../data/discoveryContent.ts';
import { resolveLegacyTaxonId } from '../data/seedTaxa/index.ts';
import type {
  AncestryStep,
  AppMode,
  DomainId,
  EvolutionaryJourney,
  EvolutionaryLeap,
  FieldGuideCollectionTab,
  MrcaComparisonResult,
  TaxonNode,
  WhosCloserChallenge,
} from '../domain/contracts.ts';
import {
  PERIOD_BOUNDS,
  ageMaToGeologicalPeriod,
} from '../domain/geochronology.ts';
import type {
  FieldGuideViewLens,
  OverlaySheetId,
  PwaRouteState,
} from '../domain/routeContracts.ts';
import {
  MAX_ABSORBED_TAXA_CACHE,
  type SerializedTaxonomyCache,
  taxonomyDatabase,
} from '../domain/taxonomyDatabase.ts';
import {
  DEFAULT_PWA_ROUTE_STATE,
  formatUrlSearch,
  getTaxonMapDefaultAgeMa,
  parseSearchQueryParam,
  parseUrlSearch,
  resolveBackAction,
  resolveTaxonIdFromParam,
} from '../domain/urlState.ts';
import type {
  OnlineMrcaVerificationResult,
  ScientificProvenanceEntry,
} from '../services/contracts.ts';
import { pingFeature } from '../services/featurePing.ts';
import { onlineTaxonomyService } from '../services/onlineTaxonomyService.ts';
import { clearServiceWorkerRuntimeCaches } from '../services/registerServiceWorker.ts';
import {
  ALLOWED_SCIENTIFIC_HOSTS,
  clearScientificCache,
  fetchGplatesPaleogeography,
  fetchGplatesReconstructedPoints,
  fetchMacrostratInterval,
  fetchPbdbHorizonLocalities,
  fetchPbdbPaleoLocalities,
  getProvenanceLedger,
  type GplatesLandPolygon,
  type MacrostratIntervalSummary,
} from '../services/scientificApiClient.ts';
import { CONTINENT_LABEL_ANCHORS } from '../views/paleoOutlines.ts';
import { clearThumbnailCache } from '../services/thumbnailService.ts';
import type {
  GeologicalPeriodFilter,
  PaleoLocality,
  SisterCladeSplit,
} from '../types/lineage.ts';

const STORAGE_KEY_DISCOVERED = 'clade_explorer_discovered_v1';
const STORAGE_KEY_BOOKMARKED = 'clade_explorer_bookmarked_v1';
const STORAGE_KEY_ABSORBED = 'clade_explorer_absorbed_taxa_v2';
const LEGACY_STORAGE_KEY_ABSORBED_V1 = 'clade_explorer_absorbed_taxa_v1';
const STORAGE_KEY_THUMBNAILS = 'clade_explorer_thumbnails_v3';
const LEGACY_STORAGE_KEY_THUMBNAILS_V2 = 'clade_explorer_thumbnails_v2';
const LEGACY_STORAGE_KEY_THUMBNAILS_V1 = 'clade_explorer_thumbnails_v1';

const DEFAULT_DISCOVERED_IDS: readonly string[] = [
  'luca',
  'eukaryota',
  'metazoa',
  'vertebrata',
  'mammalia',
  'homo-sapiens',
  'bradypus-variegatus',
  'tyrannosaurus-rex',
];

const DEFAULT_BOOKMARKED_IDS: readonly string[] = [
  'homo-sapiens',
  'bradypus-variegatus',
  'tyrannosaurus-rex',
  'luca',
];

const MAX_NAVIGATION_TRAIL = 25;
const SEARCH_DEBOUNCE_MS = 220;

let absorbedHydratedOnce = false;

function hydrateAbsorbedStorageOnce(): void {
  if (absorbedHydratedOnce) return;
  absorbedHydratedOnce = true;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY_ABSORBED_V1);
    const raw = window.localStorage.getItem(STORAGE_KEY_ABSORBED);
    if (!raw) return;
    const parsed = JSON.parse(raw) as SerializedTaxonomyCache | null;
    taxonomyDatabase.hydrateAbsorbedCache(parsed);
  } catch {
    // Ignore storage or malformed JSON errors
  }
}

function persistAbsorbedStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const snapshot = taxonomyDatabase.exportAbsorbedCache(MAX_ABSORBED_TAXA_CACHE);
    window.localStorage.setItem(STORAGE_KEY_ABSORBED, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

function readPersistedIdSet(
  storageKey: string,
  defaultIds: readonly string[],
): ReadonlySet<string> {
  const seedSet = new Set<string>(defaultIds);
  if (typeof window === 'undefined') {
    return seedSet;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      window.localStorage.setItem(storageKey, JSON.stringify(defaultIds));
      return seedSet;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return seedSet;
    }
    const next = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim().length > 0) {
        next.add(resolveLegacyTaxonId(item.trim()));
      }
    }
    if (next.size === 0) {
      for (const fallback of defaultIds) {
        next.add(fallback);
      }
    }
    return next;
  } catch {
    return seedSet;
  }
}

function persistIdSet(storageKey: string, ids: ReadonlySet<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage quota errors
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'AbortError'
  );
}

function computeDefaultCompareId(focalId: string): string {
  return focalId === 'bradypus-variegatus' ? 'homo-sapiens' : 'bradypus-variegatus';
}

function resolveCanonicalTaxonOrNull(rawId: string): TaxonNode | null {
  const canonicalId = resolveLegacyTaxonId(rawId);
  return taxonomyDatabase.getTaxonById(canonicalId) ?? taxonomyDatabase.getTaxonById(rawId);
}

function normalizeInitialRouteState(): {
  routeState: PwaRouteState;
  initialSearchQuery: string;
} {
  hydrateAbsorbedStorageOnce();
  if (typeof window === 'undefined' || !window.location.search) {
    return {
      routeState: DEFAULT_PWA_ROUTE_STATE,
      initialSearchQuery: '',
    };
  }
  const taxaRecord = taxonomyDatabase.getTaxaRecord();
  const parsed = parseUrlSearch(window.location.search, taxaRecord);
  const initialSearchQuery = parseSearchQueryParam(window.location.search) ?? '';

  const merged: PwaRouteState = {
    ...DEFAULT_PWA_ROUTE_STATE,
    ...parsed,
  };

  // Validate activeJourneyId & step index against discovery content
  let validJourneyId = merged.activeJourneyId;
  let validJourneyStep = merged.activeJourneyStep;
  if (validJourneyId) {
    const journey = getJourneyById(validJourneyId);
    if (!journey || journey.stops.length === 0) {
      validJourneyId = null;
      validJourneyStep = 0;
    } else {
      validJourneyStep = Math.max(
        0,
        Math.min(validJourneyStep, journey.stops.length - 1),
      );
    }
  } else {
    validJourneyStep = 0;
  }

  // Ensure selectedTaxonId exists
  const validTaxon =
    resolveCanonicalTaxonOrNull(merged.selectedTaxonId) ??
    taxonomyDatabase.getTaxonById(DEFAULT_PWA_ROUTE_STATE.selectedTaxonId);

  return {
    routeState: {
      ...merged,
      selectedTaxonId: validTaxon?.id ?? DEFAULT_PWA_ROUTE_STATE.selectedTaxonId,
      activeJourneyId: validJourneyId,
      activeJourneyStep: validJourneyStep,
    },
    initialSearchQuery,
  };
}

export interface WhosCloserProgress {
  readonly currentChallengeIndex: number;
  readonly selectedCandidateId: string | null;
  readonly score: number;
  readonly streak: number;
  readonly totalAnswered: number;
}

export interface CladeExplorerController {
  // Core route & topology state
  readonly routeState: PwaRouteState;
  readonly activeMode: AppMode;
  readonly activeSheet: OverlaySheetId | null;
  readonly selectedTaxon: TaxonNode;
  readonly parentTaxon: TaxonNode | null;
  readonly directChildren: readonly TaxonNode[];
  readonly sisterTaxa: readonly TaxonNode[];
  readonly ancestrySteps: readonly AncestryStep[];
  readonly isLoadingDetails: boolean;
  readonly canNavigateBack: boolean;
  readonly navigationHistory: readonly TaxonNode[];
  readonly isInlinePaleoMapOpen: boolean;

  // Discovery & Bookmarks
  readonly discoveredIds: ReadonlySet<string>;
  readonly bookmarkedIds: ReadonlySet<string>;
  readonly isFocalBookmarked: boolean;
  readonly allTaxa: readonly TaxonNode[];
  readonly featuredTaxa: readonly TaxonNode[];

  // Journeys & Splits
  readonly journeys: readonly EvolutionaryJourney[];
  readonly leaps: readonly EvolutionaryLeap[];
  readonly canonicalSplits: readonly SisterCladeSplit[];
  readonly activeJourney: EvolutionaryJourney | null;
  readonly activeJourneyStepIndex: number;

  // Who's Closer Game
  readonly challenges: readonly WhosCloserChallenge[];
  readonly gameState: WhosCloserProgress;

  // Search Overlay State
  readonly searchQuery: string;
  readonly typeaheadResults: readonly TaxonNode[];
  readonly allSearchResults: readonly TaxonNode[];
  readonly onlineSearchResults: readonly TaxonNode[];
  readonly showAllResultsModal: boolean;
  readonly isSearchingOnline: boolean;
  readonly searchDomainFilter: DomainId | null;
  readonly searchExtinctFilter: boolean | null;
  readonly searchBookmarkedOnly: boolean;

  // MRCA Compare Modal State
  readonly mrcaComparison: MrcaComparisonResult | null;
  readonly compareSearchQuery: string;
  readonly compareSearchResults: readonly TaxonNode[];
  readonly isSearchingCompareOnline: boolean;
  readonly isResolvingCompareTarget: boolean;
  readonly otolVerification: OnlineMrcaVerificationResult | null;
  readonly isVerifyingOtol: boolean;

  // PaleoMap State
  readonly effectiveScrubbedAgeMa: number;
  readonly periodFilter: GeologicalPeriodFilter;
  readonly showContemporaries: boolean;
  readonly isAtlasScrubbing: boolean;
  readonly descendantTaxonIds: ReadonlySet<string>;
  readonly liveLocalities: readonly PaleoLocality[];
  readonly gplatesLandPolygons: readonly GplatesLandPolygon[];
  readonly gplatesLandPaths: readonly string[];
  readonly gplatesSvgPaths: readonly string[];
  readonly gplatesReconstructedPoints: ReadonlyMap<string, readonly [number, number] | null>;
  readonly gplatesAgeMa: number | null;
  readonly macrostratInterval: MacrostratIntervalSummary | null;
  readonly isLoadingPbdb: boolean;
  readonly isLoadingGplates: boolean;

  // Provenance & Diagnostics
  readonly provenanceLedger: readonly ScientificProvenanceEntry[];
  readonly allowedHosts: readonly string[];
  readonly seedTaxonCount: number;
  readonly absorbedTaxonCount: number;

  // Helpers
  readonly resolveTaxon: (id: string) => TaxonNode | null;
  readonly getChildCount: (taxonId: string) => number;
  readonly getChildNodes: (taxonId: string) => readonly TaxonNode[];
  readonly isCachedTaxon: (taxonId: string) => boolean;
  readonly isAbsorbedTaxon: (taxonId: string) => boolean;
  readonly isNewlyDiscoveredInSession: (taxonId: string) => boolean;

  // Navigation & Actions
  readonly setMode: (mode: AppMode) => void;
  readonly openSheet: (sheet: OverlaySheetId) => void;
  readonly dismissSheet: () => void;
  readonly toggleInlinePaleoMap: () => void;
  readonly openPaleoMapFromExplore: () => void;
  readonly selectTaxon: (
    taxonOrId: TaxonNode | string,
    options?: {
      switchToExplore?: boolean;
      closeSheet?: boolean;
      recordTrail?: boolean;
    },
  ) => void;
  readonly selectFromHistoryIndex: (index: number) => void;
  readonly handleBackNavigation: () => void;
  readonly toggleFocalBookmark: () => void;
  readonly selectRandomUndiscovered: () => void;

  // Search Overlay Actions
  readonly setSearchQuery: (query: string) => void;
  readonly openShowAllResults: () => void;
  readonly dismissShowAllResults: () => void;
  readonly setSearchDomainFilter: (domain: DomainId | null) => void;
  readonly setSearchExtinctFilter: (extinctOnly: boolean | null) => void;
  readonly toggleSearchBookmarkedFilter: () => void;
  readonly clearSearchFilters: () => void;

  // Compare Modal Actions
  readonly openCompareModal: (compareTargetId?: string | null) => void;
  readonly openCompareWithPair: (taxonAId: string, taxonBId: string) => void;
  readonly setCompareSearchQuery: (query: string) => void;
  readonly selectCompareTarget: (taxon: TaxonNode) => void;
  readonly swapComparedTaxa: () => void;
  readonly verifyOtolMrca: () => void;

  // Journey Actions
  readonly startJourney: (journey: EvolutionaryJourney) => void;
  readonly previousJourneyStep: () => void;
  readonly nextJourneyStep: () => void;
  readonly exitJourney: () => void;
  readonly selectLeapClade: (cladeId: string) => void;

  // Game Actions
  readonly answerGameChallenge: (candidateId: string) => void;
  readonly nextGameChallenge: () => void;

  // Field Guide Actions
  readonly setFieldGuideTab: (tab: FieldGuideCollectionTab) => void;
  readonly setFieldGuideDomain: (domain: DomainId | null) => void;
  readonly setFieldGuideLens: (lens: FieldGuideViewLens) => void;

  // PaleoMap & Cache Actions
  readonly setScrubbedAgeMa: (ageMa: number) => void;
  readonly setPeriodFilter: (period: GeologicalPeriodFilter) => void;
  readonly toggleShowContemporaries: () => void;
  readonly setAtlasScrubbing: (scrubbing: boolean) => void;
  readonly fetchPbdbLocalitiesForFocal: () => void;
  readonly fetchGplatesCoastlinesForAge: () => void;
  readonly selectLocality: (locality: PaleoLocality) => void;
  readonly clearLocalCache: () => void;
}

export function useCladeExplorerController(): CladeExplorerController {
  const initialRef = useRef<{
    routeState: PwaRouteState;
    initialSearchQuery: string;
  } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = normalizeInitialRouteState();
  }

  const [routeState, setRouteState] = useState<PwaRouteState>(
    () => initialRef.current!.routeState,
  );
  const [topologyRevision, setTopologyRevision] = useState(0);

  const [discoveredIds, setDiscoveredIds] = useState<ReadonlySet<string>>(() => {
    const initial = readPersistedIdSet(STORAGE_KEY_DISCOVERED, DEFAULT_DISCOVERED_IDS);
    const initialTaxonId = initialRef.current!.routeState.selectedTaxonId;
    if (!initial.has(initialTaxonId)) {
      const next = new Set(initial);
      next.add(initialTaxonId);
      persistIdSet(STORAGE_KEY_DISCOVERED, next);
      return next;
    }
    return initial;
  });

  const [bookmarkedIds, setBookmarkedIds] = useState<ReadonlySet<string>>(() =>
    readPersistedIdSet(STORAGE_KEY_BOOKMARKED, DEFAULT_BOOKMARKED_IDS),
  );

  const [navigationTrailIds, setNavigationTrailIds] = useState<readonly string[]>(() => [
    initialRef.current!.routeState.selectedTaxonId,
  ]);

  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isInlinePaleoMapOpen, setIsInlinePaleoMapOpen] = useState(false);

  // Search overlay state
  const [searchQuery, setSearchQueryState] = useState(
    () => initialRef.current!.initialSearchQuery,
  );
  const [onlineSearchResults, setOnlineSearchResults] = useState<readonly TaxonNode[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [showAllResultsModal, setShowAllResultsModal] = useState(false);
  const [searchDomainFilter, setSearchDomainFilter] = useState<DomainId | null>(null);
  const [searchExtinctFilter, setSearchExtinctFilter] = useState<boolean | null>(null);
  const [searchBookmarkedOnly, setSearchBookmarkedOnly] = useState(false);

  // Compare modal state
  const [compareSearchQuery, setCompareSearchQueryState] = useState('');
  const [compareOnlineResults, setCompareOnlineResults] = useState<readonly TaxonNode[]>([]);
  const [isSearchingCompareOnline, setIsSearchingCompareOnline] = useState(false);
  const [isResolvingCompareTarget, setIsResolvingCompareTarget] = useState(false);
  const [otolVerification, setOtolVerification] =
    useState<OnlineMrcaVerificationResult | null>(null);
  const [isVerifyingOtol, setIsVerifyingOtol] = useState(false);

  // Who's Closer game state
  const [gameState, setGameState] = useState<WhosCloserProgress>({
    currentChallengeIndex: 0,
    selectedCandidateId: null,
    score: 0,
    streak: 0,
    totalAnswered: 0,
  });

  // PaleoMap state (separate slices so live queries never wipe multi-era seed localities)
  const [showContemporaries, setShowContemporaries] = useState(false);
  const [isAtlasScrubbing, setIsAtlasScrubbing] = useState(false);
  const [focalPbdbLocalities, setFocalPbdbLocalities] = useState<readonly PaleoLocality[]>([]);
  const [horizonPbdbLocalities, setHorizonPbdbLocalities] = useState<readonly PaleoLocality[]>([]);
  const [gplatesLandPolygons, setGplatesLandPolygons] = useState<readonly GplatesLandPolygon[]>([]);
  const [gplatesLandPaths, setGplatesLandPaths] = useState<readonly string[]>([]);
  const [gplatesSvgPaths, setGplatesSvgPaths] = useState<readonly string[]>([]);
  const [gplatesReconstructedPoints, setGplatesReconstructedPoints] = useState<
    ReadonlyMap<string, readonly [number, number] | null>
  >(() => new Map());
  const [gplatesAgeMa, setGplatesAgeMa] = useState<number | null>(null);
  const [macrostratInterval, setMacrostratInterval] =
    useState<MacrostratIntervalSummary | null>(null);
  const [isLoadingFocalPbdb, setIsLoadingFocalPbdb] = useState(false);
  const [isLoadingHorizonPbdb, setIsLoadingHorizonPbdb] = useState(false);
  const [isLoadingGplates, setIsLoadingGplates] = useState(false);
  const gplatesAgeMaRef = useRef<number | null>(null);
  gplatesAgeMaRef.current = gplatesAgeMa;
  const gplatesSyncKeyRef = useRef<string>('');

  // Cancellation & URL sync refs
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailLoadingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const compareSearchAbortRef = useRef<AbortController | null>(null);
  const compareResolveAbortRef = useRef<AbortController | null>(null);
  const otolAbortRef = useRef<AbortController | null>(null);
  const pbdbAbortRef = useRef<AbortController | null>(null);
  const pbdbHorizonAbortRef = useRef<AbortController | null>(null);
  const gplatesAbortRef = useRef<AbortController | null>(null);
  const macrostratAbortRef = useRef<AbortController | null>(null);
  const replaceStateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isPopStateUpdateRef = useRef(false);
  const prevPushKeyRef = useRef('');
  const prevSearchRef = useRef('');

  const markDiscovered = useCallback((rawId: string) => {
    const canonicalId = resolveLegacyTaxonId(rawId);
    if (!canonicalId) return;
    setDiscoveredIds((prev) => {
      if (prev.has(canonicalId)) return prev;
      const next = new Set(prev);
      next.add(canonicalId);
      persistIdSet(STORAGE_KEY_DISCOVERED, next);
      return next;
    });
  }, []);

  const triggerTaxonResolution = useCallback((taxon: TaxonNode) => {
    if (onlineTaxonomyService.isFullyResolved(taxon.id)) {
      return;
    }
    detailAbortRef.current?.abort();
    if (detailLoadingTimerRef.current !== null) {
      clearTimeout(detailLoadingTimerRef.current);
      detailLoadingTimerRef.current = null;
    }
    const controller = new AbortController();
    detailAbortRef.current = controller;
    detailLoadingTimerRef.current = setTimeout(() => {
      detailLoadingTimerRef.current = null;
      if (detailAbortRef.current === controller && !controller.signal.aborted) {
        setIsLoadingDetails(true);
      }
    }, 180);

    void onlineTaxonomyService
      .resolveTaxonDetails(taxon, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        persistAbsorbedStorage();
        setTopologyRevision((rev) => rev + 1);
        if (result.resolvedTaxon.id !== taxon.id) {
          setRouteState((prev) =>
            prev.selectedTaxonId === taxon.id
              ? { ...prev, selectedTaxonId: result.resolvedTaxon.id }
              : prev,
          );
        }
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
      })
      .finally(() => {
        if (detailAbortRef.current === controller) {
          if (detailLoadingTimerRef.current !== null) {
            clearTimeout(detailLoadingTimerRef.current);
            detailLoadingTimerRef.current = null;
          }
          setIsLoadingDetails(false);
        }
      });
  }, []);

  // Resolve initial focal taxon details if needed
  useEffect(() => {
    const initialTaxon = resolveCanonicalTaxonOrNull(routeState.selectedTaxonId);
    if (initialTaxon) {
      triggerTaxonResolution(initialTaxon);
    }
    return () => {
      if (detailLoadingTimerRef.current !== null) {
        clearTimeout(detailLoadingTimerRef.current);
        detailLoadingTimerRef.current = null;
      }
      detailAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      compareSearchAbortRef.current?.abort();
      compareResolveAbortRef.current?.abort();
      otolAbortRef.current?.abort();
      pbdbAbortRef.current?.abort();
      pbdbHorizonAbortRef.current?.abort();
      gplatesAbortRef.current?.abort();
      macrostratAbortRef.current?.abort();
      if (replaceStateTimerRef.current !== null) {
        clearTimeout(replaceStateTimerRef.current);
        replaceStateTimerRef.current = null;
      }
    };
    // Initial mount resolution only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 220ms debounced online search for SearchOverlaySheet
  useEffect(() => {
    const trimmed = searchQuery.trim();
    searchAbortRef.current?.abort();

    if (trimmed.length < 2) {
      setOnlineSearchResults([]);
      setIsSearchingOnline(false);
      return;
    }

    setIsSearchingOnline(true);
    const controller = new AbortController();
    searchAbortRef.current = controller;

    const timer = setTimeout(() => {
      void onlineTaxonomyService
        .searchOnlineSpecies(trimmed, 50, controller.signal)
        .then((results) => {
          if (controller.signal.aborted) return;
          setOnlineSearchResults(results);
        })
        .catch((error: unknown) => {
          if (isAbortError(error)) return;
          setOnlineSearchResults([]);
        })
        .finally(() => {
          if (searchAbortRef.current === controller) {
            setIsSearchingOnline(false);
          }
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // 220ms debounced online search for MrcaCompareModal
  useEffect(() => {
    const trimmed = compareSearchQuery.trim();
    compareSearchAbortRef.current?.abort();

    if (trimmed.length < 2) {
      setCompareOnlineResults([]);
      setIsSearchingCompareOnline(false);
      return;
    }

    setIsSearchingCompareOnline(true);
    const controller = new AbortController();
    compareSearchAbortRef.current = controller;

    const timer = setTimeout(() => {
      void onlineTaxonomyService
        .searchOnlineSpecies(trimmed, 25, controller.signal)
        .then((results) => {
          if (controller.signal.aborted) return;
          setCompareOnlineResults(results);
        })
        .catch((error: unknown) => {
          if (isAbortError(error)) return;
          setCompareOnlineResults([]);
        })
        .finally(() => {
          if (compareSearchAbortRef.current === controller) {
            setIsSearchingCompareOnline(false);
          }
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [compareSearchQuery]);

  // Reset OTOL verification when compared pair changes
  useEffect(() => {
    otolAbortRef.current?.abort();
    setOtolVerification(null);
    setIsVerifyingOtol(false);
  }, [routeState.selectedTaxonId, routeState.compareTaxonId]);

  // Listen to browser popstate for OS/browser back & forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const taxaRecord = taxonomyDatabase.getTaxaRecord();
      const parsed = parseUrlSearch(window.location.search, taxaRecord);
      const parsedSearch = parseSearchQueryParam(window.location.search);

      isPopStateUpdateRef.current = true;
      setRouteState((prev) => {
        const next: PwaRouteState = {
          ...DEFAULT_PWA_ROUTE_STATE,
          ...parsed,
        };
        const targetTaxon = resolveCanonicalTaxonOrNull(next.selectedTaxonId);
        if (targetTaxon) {
          markDiscovered(targetTaxon.id);
          triggerTaxonResolution(targetTaxon);
          setNavigationTrailIds((trail) => {
            if (trail[trail.length - 1] === targetTaxon.id) return trail;
            return [...trail, targetTaxon.id].slice(-MAX_NAVIGATION_TRAIL);
          });
        }
        return {
          ...prev,
          ...next,
        };
      });
      if (parsedSearch !== null) {
        setSearchQueryState(parsedSearch);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [markDiscovered, triggerTaxonResolution]);

  // Sync URL search state (pushState on mode/taxon/sheet/journey/compare; replaceState on timeline/filters)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = formatUrlSearch(routeState);
    const pushKey = [
      routeState.mode,
      routeState.selectedTaxonId,
      routeState.compareTaxonId ?? '',
      routeState.activeSheet ?? '',
      routeState.activeJourneyId ?? '',
      String(routeState.activeJourneyStep),
    ].join('|');

    if (isPopStateUpdateRef.current) {
      isPopStateUpdateRef.current = false;
      prevPushKeyRef.current = pushKey;
      prevSearchRef.current = nextSearch;
      return;
    }

    if (!prevPushKeyRef.current) {
      prevPushKeyRef.current = pushKey;
      prevSearchRef.current = nextSearch;
      if (window.location.search !== nextSearch) {
        const targetUrl = nextSearch || window.location.pathname;
        window.history.replaceState(null, '', targetUrl);
      }
      return;
    }

    if (prevSearchRef.current === nextSearch && window.location.search === nextSearch) {
      prevPushKeyRef.current = pushKey;
      return;
    }

    const targetUrl = nextSearch || window.location.pathname;
    if (replaceStateTimerRef.current !== null) {
      clearTimeout(replaceStateTimerRef.current);
      replaceStateTimerRef.current = null;
    }

    if (prevPushKeyRef.current !== pushKey) {
      try {
        window.history.pushState(null, '', targetUrl);
      } catch {
        // Ignore history rate-limit / sandbox errors
      }
      prevPushKeyRef.current = pushKey;
      prevSearchRef.current = nextSearch;
    } else {
      prevPushKeyRef.current = pushKey;
      prevSearchRef.current = nextSearch;
      replaceStateTimerRef.current = setTimeout(() => {
        replaceStateTimerRef.current = null;
        try {
          window.history.replaceState(null, '', targetUrl);
        } catch {
          // Ignore WebKit/Firefox replaceState rate-limit SecurityError
        }
      }, 180);
    }
  }, [routeState]);

  // Derived Taxon & Tree Slices (recomputed whenever selectedTaxonId or topologyRevision changes)
  const selectedTaxon = useMemo<TaxonNode>(() => {
    void topologyRevision;
    return (
      resolveCanonicalTaxonOrNull(routeState.selectedTaxonId) ??
      taxonomyDatabase.getTaxonById(DEFAULT_PWA_ROUTE_STATE.selectedTaxonId) ??
      taxonomyDatabase.getAllTaxa()[0]!
    );
  }, [routeState.selectedTaxonId, topologyRevision]);

  const parentTaxon = useMemo(() => {
    void topologyRevision;
    return taxonomyDatabase.getParentTaxon(selectedTaxon.id);
  }, [selectedTaxon.id, topologyRevision]);

  const directChildren = useMemo(() => {
    void topologyRevision;
    return taxonomyDatabase.getChildren(selectedTaxon.id);
  }, [selectedTaxon.id, topologyRevision]);

  const sisterTaxa = useMemo(() => {
    void topologyRevision;
    return taxonomyDatabase.getSisterTaxa(selectedTaxon.id);
  }, [selectedTaxon.id, topologyRevision]);

  const ancestrySteps = useMemo(() => {
    void topologyRevision;
    return taxonomyDatabase.getAncestryToLuca(selectedTaxon.id);
  }, [selectedTaxon.id, topologyRevision]);

  const navigationHistory = useMemo<readonly TaxonNode[]>(() => {
    void topologyRevision;
    const nodes: TaxonNode[] = [];
    for (const id of navigationTrailIds) {
      const node = taxonomyDatabase.getTaxonById(id);
      if (node) nodes.push(node);
    }
    return nodes;
  }, [navigationTrailIds, topologyRevision]);

  const allTaxa = useMemo(() => {
    void topologyRevision;
    return taxonomyDatabase.getAllTaxa();
  }, [topologyRevision]);

  const featuredTaxa = useMemo(() => {
    void topologyRevision;
    const hasFilter =
      searchDomainFilter !== null ||
      searchExtinctFilter !== null ||
      searchBookmarkedOnly;

    if (!hasFilter) {
      return taxonomyDatabase.getFeaturedTaxa();
    }

    return taxonomyDatabase.getAllTaxa().filter((taxon) => {
      if (searchDomainFilter !== null && taxon.domain !== searchDomainFilter) {
        return false;
      }
      if (searchExtinctFilter !== null && taxon.isExtinct !== searchExtinctFilter) {
        return false;
      }
      if (searchBookmarkedOnly && !bookmarkedIds.has(taxon.id)) {
        return false;
      }
      return true;
    });
  }, [
    topologyRevision,
    searchDomainFilter,
    searchExtinctFilter,
    searchBookmarkedOnly,
    bookmarkedIds,
  ]);

  // Combined Local + Online Search Results
  const allSearchResults = useMemo(() => {
    void topologyRevision;
    const trimmed = searchQuery.trim();
    if (!trimmed) return [];
    const localHits = taxonomyDatabase.searchAllLocal(trimmed);
    const mergedBySci = new Map<string, TaxonNode>();
    for (const hit of localHits) {
      mergedBySci.set(hit.scientificName.trim().toLowerCase(), hit);
    }
    for (const onlineHit of onlineSearchResults) {
      const key = onlineHit.scientificName.trim().toLowerCase();
      if (!mergedBySci.has(key)) {
        mergedBySci.set(key, onlineHit);
      }
    }
    return taxonomyDatabase.rankAndSortResults(trimmed, Array.from(mergedBySci.values()));
  }, [searchQuery, onlineSearchResults, topologyRevision]);

  const typeaheadResults = useMemo(
    () => allSearchResults.slice(0, 10),
    [allSearchResults],
  );

  // Combined Local + Online Compare Search Results
  const compareSearchResults = useMemo(() => {
    void topologyRevision;
    const trimmed = compareSearchQuery.trim();
    if (!trimmed) return [];
    const localHits = taxonomyDatabase.searchAllLocal(trimmed);
    const mergedBySci = new Map<string, TaxonNode>();
    for (const hit of localHits) {
      mergedBySci.set(hit.scientificName.trim().toLowerCase(), hit);
    }
    for (const onlineHit of compareOnlineResults) {
      const key = onlineHit.scientificName.trim().toLowerCase();
      if (!mergedBySci.has(key)) {
        mergedBySci.set(key, onlineHit);
      }
    }
    return taxonomyDatabase.rankAndSortResults(trimmed, Array.from(mergedBySci.values()));
  }, [compareSearchQuery, compareOnlineResults, topologyRevision]);

  const mrcaComparison = useMemo(() => {
    void topologyRevision;
    if (!routeState.compareTaxonId) return null;
    return taxonomyDatabase.computeMrcaComparison(
      selectedTaxon.id,
      resolveLegacyTaxonId(routeState.compareTaxonId),
    );
  }, [selectedTaxon.id, routeState.compareTaxonId, topologyRevision]);

  const activeJourney = useMemo(
    () => (routeState.activeJourneyId ? getJourneyById(routeState.activeJourneyId) : null),
    [routeState.activeJourneyId],
  );

  const effectiveScrubbedAgeMa = useMemo(
    () => routeState.scrubbedAgeMa ?? getTaxonMapDefaultAgeMa(selectedTaxon),
    [routeState.scrubbedAgeMa, selectedTaxon],
  );

  const descendantTaxonIds = useMemo<ReadonlySet<string>>(() => {
    if (selectedTaxon.rank === 'species') return new Set<string>();
    const set = new Set<string>();
    for (const taxon of allTaxa) {
      if (
        taxon.id !== selectedTaxon.id &&
        taxon.ancestorPathIds.includes(selectedTaxon.id)
      ) {
        set.add(taxon.id);
      }
    }
    return set;
  }, [allTaxa, selectedTaxon.id, selectedTaxon.rank]);

  const liveLocalities = useMemo<readonly PaleoLocality[]>(() => {
    const merged = new Map<string, PaleoLocality>();
    for (const loc of focalPbdbLocalities) {
      merged.set(loc.occurrenceId, loc);
    }
    for (const loc of SEED_PALEO_LOCALITIES) {
      if (!merged.has(loc.occurrenceId)) {
        merged.set(loc.occurrenceId, loc);
      }
    }
    if (showContemporaries) {
      for (const loc of horizonPbdbLocalities) {
        if (!merged.has(loc.occurrenceId)) {
          merged.set(loc.occurrenceId, loc);
        }
      }
    }
    return Array.from(merged.values());
  }, [focalPbdbLocalities, horizonPbdbLocalities, showContemporaries]);

  const collectModernCoordsForGplates = useCallback((): (readonly [number, number])[] => {
    const coords: (readonly [number, number])[] = [];
    for (const anchor of Object.values(CONTINENT_LABEL_ANCHORS)) {
      coords.push(anchor);
    }
    const sources: readonly (readonly PaleoLocality[])[] = showContemporaries
      ? [focalPbdbLocalities, SEED_PALEO_LOCALITIES, horizonPbdbLocalities]
      : [focalPbdbLocalities, SEED_PALEO_LOCALITIES];
    for (const list of sources) {
      for (const loc of list) {
        const lng = Number.isFinite(loc.modernLng) ? loc.modernLng : loc.paleoLng;
        const lat = Number.isFinite(loc.modernLat) ? loc.modernLat : loc.paleoLat;
        if (Number.isFinite(lng) && Number.isFinite(lat)) {
          coords.push([lng, lat]);
        }
      }
    }
    return coords;
  }, [focalPbdbLocalities, horizonPbdbLocalities, showContemporaries]);

  const isAtlasOpen =
    routeState.activeSheet === 'paleomap' ||
    (routeState.mode === 'explore' && isInlinePaleoMapOpen);

  // Reset scrubbing flag when atlas closes or focal taxon changes
  useEffect(() => {
    setIsAtlasScrubbing(false);
  }, [isAtlasOpen, selectedTaxon.id]);

  // Auto-sync PBDB focal localities when atlas is open and focal taxon changes
  useEffect(() => {
    if (!isAtlasOpen) return;
    const skipAutoFetchIds = new Set(['luca', 'cellular-organisms', 'bacteria', 'archaea']);
    if (skipAutoFetchIds.has(selectedTaxon.id)) {
      setFocalPbdbLocalities([]);
      return;
    }

    pbdbAbortRef.current?.abort();
    const controller = new AbortController();
    pbdbAbortRef.current = controller;
    setIsLoadingFocalPbdb(true);

    const cleanName =
      selectedTaxon.scientificName.split('(')[0]?.trim() ?? selectedTaxon.scientificName;
    const isSpecies = selectedTaxon.rank === 'species';
    const strat = selectedTaxon.stratigraphy;

    void fetchPbdbPaleoLocalities(cleanName, controller.signal, {
      earlyAgeMa: strat?.earlyAgeMa ?? 0,
      lateAgeMa: strat?.lateAgeMa ?? 0,
      allowGenusFallback: !isSpecies,
    })
      .then((records) => {
        if (controller.signal.aborted) return;
        const lowerClean = cleanName.toLowerCase();
        const tagged = records.slice(0, 40).map((loc) =>
          !isSpecies || (loc.taxonName ?? '').trim().toLowerCase() === lowerClean
            ? { ...loc, cladeId: selectedTaxon.id }
            : loc,
        );
        setFocalPbdbLocalities(tagged);
        setTopologyRevision((rev) => rev + 1);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
      })
      .finally(() => {
        if (pbdbAbortRef.current === controller) {
          setIsLoadingFocalPbdb(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [
    isAtlasOpen,
    selectedTaxon.id,
    selectedTaxon.rank,
    selectedTaxon.scientificName,
    selectedTaxon.stratigraphy?.earlyAgeMa,
    selectedTaxon.stratigraphy?.lateAgeMa,
  ]);

  // Auto-sync HD GPlates coastlines + reconstructed points atomically when scrubbing settles
  useEffect(() => {
    if (!isAtlasOpen || isAtlasScrubbing) {
      if (isAtlasScrubbing) {
        gplatesAbortRef.current?.abort();
        pbdbHorizonAbortRef.current?.abort();
        macrostratAbortRef.current?.abort();
      }
      setIsLoadingHorizonPbdb(false);
      setIsLoadingGplates(false);
      return;
    }

    const targetGplatesAge =
      effectiveScrubbedAgeMa <= 750
        ? Math.max(0, Math.min(750, Math.round(effectiveScrubbedAgeMa)))
        : null;

    const coordsForSync = targetGplatesAge !== null ? collectModernCoordsForGplates() : [];
    const syncKey =
      targetGplatesAge !== null ? `${targetGplatesAge}|${coordsForSync.length}` : 'none';

    if (targetGplatesAge === null) {
      gplatesAbortRef.current?.abort();
      gplatesSyncKeyRef.current = 'none';
      setGplatesLandPolygons([]);
      setGplatesLandPaths([]);
      setGplatesSvgPaths([]);
      setGplatesReconstructedPoints(new Map());
      setGplatesAgeMa(null);
      setIsLoadingGplates(false);
    } else if (
      gplatesAgeMaRef.current !== targetGplatesAge ||
      gplatesSyncKeyRef.current !== syncKey
    ) {
      setIsLoadingGplates(true);
    } else {
      gplatesAbortRef.current?.abort();
      setIsLoadingGplates(false);
    }

    const shouldFetchHorizon =
      showContemporaries &&
      effectiveScrubbedAgeMa >= 0.02 &&
      effectiveScrubbedAgeMa <= 580;

    if (!shouldFetchHorizon) {
      pbdbHorizonAbortRef.current?.abort();
      setIsLoadingHorizonPbdb(false);
    } else {
      setIsLoadingHorizonPbdb(true);
    }

    const timer = setTimeout(() => {
      if (
        targetGplatesAge !== null &&
        (gplatesAgeMaRef.current !== targetGplatesAge || gplatesSyncKeyRef.current !== syncKey)
      ) {
        gplatesAbortRef.current?.abort();
        const gpController = new AbortController();
        gplatesAbortRef.current = gpController;
        setIsLoadingGplates(true);

        void Promise.all([
          fetchGplatesPaleogeography(targetGplatesAge, gpController.signal),
          fetchGplatesReconstructedPoints(
            coordsForSync,
            targetGplatesAge,
            gpController.signal,
          ).catch(() => new Map<string, readonly [number, number] | null>()),
        ])
          .then(([geo, pts]) => {
            if (gpController.signal.aborted) return;
            gplatesSyncKeyRef.current = syncKey;
            setGplatesLandPolygons(geo.landPolygons);
            setGplatesLandPaths(geo.landPolygonPaths);
            setGplatesSvgPaths(geo.coastlinePaths);
            setGplatesReconstructedPoints(pts);
            setGplatesAgeMa(geo.ageMa);
            setTopologyRevision((rev) => rev + 1);
          })
          .catch((error: unknown) => {
            if (isAbortError(error)) return;
          })
          .finally(() => {
            if (gplatesAbortRef.current === gpController) {
              setIsLoadingGplates(false);
            }
          });
      }

      if (shouldFetchHorizon) {
        pbdbHorizonAbortRef.current?.abort();
        const hController = new AbortController();
        pbdbHorizonAbortRef.current = hController;
        setIsLoadingHorizonPbdb(true);

        void fetchPbdbHorizonLocalities(effectiveScrubbedAgeMa, hController.signal)
          .then((records) => {
            if (hController.signal.aborted) return;
            setHorizonPbdbLocalities(records.slice(0, 40));
            setTopologyRevision((rev) => rev + 1);
          })
          .catch((error: unknown) => {
            if (isAbortError(error)) return;
          })
          .finally(() => {
            if (pbdbHorizonAbortRef.current === hController) {
              setIsLoadingHorizonPbdb(false);
            }
          });
      }

      macrostratAbortRef.current?.abort();
      const mController = new AbortController();
      macrostratAbortRef.current = mController;
      void fetchMacrostratInterval(effectiveScrubbedAgeMa, mController.signal)
        .then((interval) => {
          if (mController.signal.aborted) return;
          setMacrostratInterval(interval);
        })
        .catch((error: unknown) => {
          if (isAbortError(error)) return;
        });
    }, 160);

    return () => {
      clearTimeout(timer);
    };
  }, [
    isAtlasOpen,
    isAtlasScrubbing,
    showContemporaries,
    effectiveScrubbedAgeMa,
    collectModernCoordsForGplates,
  ]);

  // Actions
  const selectTaxon = useCallback(
    (
      taxonOrId: TaxonNode | string,
      options?: {
        switchToExplore?: boolean;
        closeSheet?: boolean;
        recordTrail?: boolean;
      },
    ) => {
      const incomingTaxon =
        typeof taxonOrId === 'string' ? resolveCanonicalTaxonOrNull(taxonOrId) : taxonOrId;
      if (!incomingTaxon) return;

      // Ensure an online search hit is registered in the local DB immediately
      let targetTaxon = incomingTaxon;
      if (!taxonomyDatabase.getTaxonById(incomingTaxon.id)) {
        taxonomyDatabase.absorbTaxa([incomingTaxon]);
        persistAbsorbedStorage();
        setTopologyRevision((rev) => rev + 1);
        targetTaxon = taxonomyDatabase.getTaxonById(incomingTaxon.id) ?? incomingTaxon;
      }

      const switchToExplore = options?.switchToExplore ?? true;
      const closeSheet = options?.closeSheet ?? true;
      const recordTrail = options?.recordTrail ?? true;

      markDiscovered(targetTaxon.id);

      if (recordTrail) {
        setNavigationTrailIds((prev) => {
          if (prev[prev.length - 1] === targetTaxon.id) return prev;
          return [...prev, targetTaxon.id].slice(-MAX_NAVIGATION_TRAIL);
        });
      }

      setRouteState((prev) => ({
        ...prev,
        mode: switchToExplore ? 'explore' : prev.mode,
        selectedTaxonId: targetTaxon.id,
        activeSheet: closeSheet ? null : prev.activeSheet,
        scrubbedAgeMa: null,
        periodFilter: 'all',
      }));

      triggerTaxonResolution(targetTaxon);
    },
    [markDiscovered, triggerTaxonResolution],
  );

  const selectFromHistoryIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= navigationTrailIds.length) return;
      const targetId = navigationTrailIds[index];
      if (!targetId) return;
      const targetTaxon = resolveCanonicalTaxonOrNull(targetId);
      if (!targetTaxon) return;
      setNavigationTrailIds(navigationTrailIds.slice(0, index + 1));
      selectTaxon(targetTaxon, {
        switchToExplore: true,
        closeSheet: true,
        recordTrail: false,
      });
    },
    [navigationTrailIds, selectTaxon],
  );

  const setMode = useCallback((mode: AppMode) => {
    pingFeature(mode);
    setRouteState((prev) => ({
      ...prev,
      mode,
      activeSheet: null,
    }));
  }, []);

  const openSheet = useCallback((sheet: OverlaySheetId) => {
    if (sheet === 'paleomap') {
      pingFeature('paleomap');
    }
    setRouteState((prev) => {
      if (sheet === 'compare') {
        const nextCompare =
          prev.compareTaxonId && prev.compareTaxonId !== prev.selectedTaxonId
            ? prev.compareTaxonId
            : computeDefaultCompareId(prev.selectedTaxonId);
        return {
          ...prev,
          activeSheet: 'compare',
          compareTaxonId: nextCompare,
        };
      }
      return {
        ...prev,
        activeSheet: sheet,
      };
    });
    if (sheet === 'about') {
      setTopologyRevision((rev) => rev + 1);
    }
  }, []);

  const dismissSheet = useCallback(() => {
    setShowAllResultsModal(false);
    setRouteState((prev) =>
      prev.activeSheet === null ? prev : { ...prev, activeSheet: null },
    );
  }, []);

  const toggleInlinePaleoMap = useCallback(() => {
    setIsInlinePaleoMapOpen((prev) => !prev);
  }, []);

  const openPaleoMapFromExplore = useCallback(() => {
    pingFeature('paleomap');
    if (typeof window !== 'undefined' && window.innerWidth >= 1100 && routeState.mode === 'explore') {
      setIsInlinePaleoMapOpen((prev) => !prev);
    } else {
      openSheet('paleomap');
    }
  }, [openSheet, routeState.mode]);

  const handleBackNavigation = useCallback(() => {
    const action = resolveBackAction(
      routeState.activeSheet,
      routeState.mode,
      navigationTrailIds,
    );
    switch (action.type) {
      case 'close-sheet':
        dismissSheet();
        break;
      case 'return-to-explore':
        setMode('explore');
        break;
      case 'pop-taxon-history': {
        const target = resolveCanonicalTaxonOrNull(action.targetTaxonId);
        setNavigationTrailIds((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
        if (target) {
          selectTaxon(target, {
            switchToExplore: true,
            closeSheet: true,
            recordTrail: false,
          });
        }
        break;
      }
      case 'noop':
        break;
    }
  }, [
    routeState.activeSheet,
    routeState.mode,
    navigationTrailIds,
    dismissSheet,
    setMode,
    selectTaxon,
  ]);

  // Global Escape key listener for active overlay sheets
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.defaultPrevented) return;
      if (showAllResultsModal) {
        event.preventDefault();
        setShowAllResultsModal(false);
        return;
      }
      if (routeState.activeSheet !== null) {
        event.preventDefault();
        dismissSheet();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [routeState.activeSheet, showAllResultsModal, dismissSheet]);

  const toggleFocalBookmark = useCallback(() => {
    const id = selectedTaxon.id;
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      persistIdSet(STORAGE_KEY_BOOKMARKED, next);
      return next;
    });
  }, [selectedTaxon.id]);

  const selectRandomUndiscovered = useCallback(() => {
    const candidates = taxonomyDatabase.getAllTaxa();
    if (candidates.length === 0) return;
    const undiscovered = candidates.filter((t) => !discoveredIds.has(t.id));
    const pool = undiscovered.length > 0 ? undiscovered : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    if (chosen) {
      selectTaxon(chosen, { switchToExplore: true, closeSheet: true });
    }
  }, [discoveredIds, selectTaxon]);

  // Compare Modal Actions
  const openCompareModal = useCallback((compareTargetId?: string | null) => {
    setCompareSearchQueryState('');
    setRouteState((prev) => {
      const resolvedTarget = compareTargetId
        ? resolveLegacyTaxonId(compareTargetId)
        : null;
      const nextCompare =
        resolvedTarget ??
        (prev.compareTaxonId && prev.compareTaxonId !== prev.selectedTaxonId
          ? prev.compareTaxonId
          : computeDefaultCompareId(prev.selectedTaxonId));
      return {
        ...prev,
        activeSheet: 'compare',
        compareTaxonId: nextCompare,
      };
    });
  }, []);

  const openCompareWithPair = useCallback(
    (taxonAId: string, taxonBId: string) => {
      const canonicalA = resolveLegacyTaxonId(taxonAId);
      const canonicalB = resolveLegacyTaxonId(taxonBId);
      const nodeA = resolveCanonicalTaxonOrNull(canonicalA);
      const nodeB = resolveCanonicalTaxonOrNull(canonicalB);

      if (nodeA) markDiscovered(nodeA.id);
      if (nodeB) markDiscovered(nodeB.id);

      setCompareSearchQueryState('');

      if (nodeA) {
        setNavigationTrailIds((prev) => {
          if (prev[prev.length - 1] === nodeA.id) return prev;
          return [...prev, nodeA.id].slice(-MAX_NAVIGATION_TRAIL);
        });
        triggerTaxonResolution(nodeA);
      }

      setRouteState((prev) => ({
        ...prev,
        selectedTaxonId: nodeA?.id ?? prev.selectedTaxonId,
        compareTaxonId: nodeB?.id ?? canonicalB,
        activeSheet: 'compare',
      }));
    },
    [markDiscovered, triggerTaxonResolution],
  );

  const selectCompareTarget = useCallback(
    (taxon: TaxonNode) => {
      let target = taxon;
      if (!taxonomyDatabase.getTaxonById(taxon.id)) {
        taxonomyDatabase.absorbTaxa([taxon]);
        persistAbsorbedStorage();
        setTopologyRevision((rev) => rev + 1);
        target = taxonomyDatabase.getTaxonById(taxon.id) ?? taxon;
      }

      markDiscovered(target.id);
      setCompareSearchQueryState('');
      setRouteState((prev) => ({
        ...prev,
        compareTaxonId: target.id,
      }));

      if (!onlineTaxonomyService.isFullyResolved(target.id)) {
        compareResolveAbortRef.current?.abort();
        const controller = new AbortController();
        compareResolveAbortRef.current = controller;
        setIsResolvingCompareTarget(true);

        void onlineTaxonomyService
          .resolveTaxonDetails(target, controller.signal)
          .then((res) => {
            if (controller.signal.aborted) return;
            persistAbsorbedStorage();
            setTopologyRevision((rev) => rev + 1);
            setRouteState((prev) =>
              prev.compareTaxonId === target.id
                ? { ...prev, compareTaxonId: res.resolvedTaxon.id }
                : prev,
            );
          })
          .catch((error: unknown) => {
            if (isAbortError(error)) return;
          })
          .finally(() => {
            if (compareResolveAbortRef.current === controller) {
              setIsResolvingCompareTarget(false);
            }
          });
      }
    },
    [markDiscovered],
  );

  const swapComparedTaxa = useCallback(() => {
    setRouteState((prev) => {
      if (!prev.compareTaxonId) return prev;
      return {
        ...prev,
        selectedTaxonId: prev.compareTaxonId,
        compareTaxonId: prev.selectedTaxonId,
      };
    });
  }, []);

  const verifyOtolMrca = useCallback(() => {
    if (!mrcaComparison) return;
    otolAbortRef.current?.abort();
    const controller = new AbortController();
    otolAbortRef.current = controller;
    setIsVerifyingOtol(true);

    void onlineTaxonomyService
      .fetchOtolSyntheticMrca(
        mrcaComparison.taxonA,
        mrcaComparison.taxonB,
        controller.signal,
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setOtolVerification(res);
        setTopologyRevision((rev) => rev + 1);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        setOtolVerification(null);
      })
      .finally(() => {
        if (otolAbortRef.current === controller) {
          setIsVerifyingOtol(false);
        }
      });
  }, [mrcaComparison]);

  // Journey Actions
  const startJourney = useCallback(
    (journey: EvolutionaryJourney) => {
      const firstStop = journey.stops[0];
      if (!firstStop) return;
      pingFeature('journeys');
      const canonicalStopId = resolveLegacyTaxonId(firstStop.taxonId);
      const stopTaxon =
        resolveCanonicalTaxonOrNull(canonicalStopId) ??
        resolveCanonicalTaxonOrNull(journey.heroTaxonId);

      if (stopTaxon) {
        markDiscovered(stopTaxon.id);
        setNavigationTrailIds((prev) => {
          if (prev[prev.length - 1] === stopTaxon.id) return prev;
          return [...prev, stopTaxon.id].slice(-MAX_NAVIGATION_TRAIL);
        });
        triggerTaxonResolution(stopTaxon);
      }

      setRouteState((prev) => ({
        ...prev,
        mode: 'explore',
        activeSheet: null,
        activeJourneyId: journey.id,
        activeJourneyStep: 0,
        selectedTaxonId: stopTaxon?.id ?? prev.selectedTaxonId,
        scrubbedAgeMa: null,
        periodFilter: 'all',
      }));
    },
    [markDiscovered, triggerTaxonResolution],
  );

  const navigateJourneyStep = useCallback(
    (delta: -1 | 1) => {
      if (!activeJourney) return;
      const nextStep = routeState.activeJourneyStep + delta;
      if (nextStep < 0 || nextStep >= activeJourney.stops.length) return;
      const stop = activeJourney.stops[nextStep];
      if (!stop) return;
      const stopTaxon = resolveCanonicalTaxonOrNull(stop.taxonId);

      if (stopTaxon) {
        markDiscovered(stopTaxon.id);
        setNavigationTrailIds((prev) => {
          if (prev[prev.length - 1] === stopTaxon.id) return prev;
          return [...prev, stopTaxon.id].slice(-MAX_NAVIGATION_TRAIL);
        });
        triggerTaxonResolution(stopTaxon);
      }

      setRouteState((prev) => ({
        ...prev,
        activeJourneyStep: nextStep,
        selectedTaxonId: stopTaxon?.id ?? prev.selectedTaxonId,
        scrubbedAgeMa: null,
        periodFilter: 'all',
      }));
    },
    [
      activeJourney,
      routeState.activeJourneyStep,
      markDiscovered,
      triggerTaxonResolution,
    ],
  );

  const exitJourney = useCallback(() => {
    setRouteState((prev) => ({
      ...prev,
      activeJourneyId: null,
      activeJourneyStep: 0,
    }));
  }, []);

  const selectLeapClade = useCallback(
    (cladeId: string) => {
      selectTaxon(cladeId, { switchToExplore: true, closeSheet: true });
    },
    [selectTaxon],
  );

  // Who's Closer Game Actions
  const answerGameChallenge = useCallback(
    (candidateId: string) => {
      const challenge = WHOS_CLOSER_CHALLENGES[gameState.currentChallengeIndex];
      if (!challenge || gameState.selectedCandidateId !== null) return;

      const isCorrect = candidateId === challenge.closerCandidateId;
      markDiscovered(challenge.anchorTaxonId);
      markDiscovered(challenge.closerCandidateId);

      setGameState((prev) => {
        if (prev.selectedCandidateId !== null) return prev;
        return {
          ...prev,
          selectedCandidateId: candidateId,
          score: prev.score + (isCorrect ? 1 : 0),
          streak: isCorrect ? prev.streak + 1 : 0,
          totalAnswered: prev.totalAnswered + 1,
        };
      });
    },
    [gameState.currentChallengeIndex, gameState.selectedCandidateId, markDiscovered],
  );

  const nextGameChallenge = useCallback(() => {
    setGameState((prev) => ({
      ...prev,
      currentChallengeIndex:
        WHOS_CLOSER_CHALLENGES.length > 0
          ? (prev.currentChallengeIndex + 1) % WHOS_CLOSER_CHALLENGES.length
          : 0,
      selectedCandidateId: null,
    }));
  }, []);

  // Field Guide Actions
  const setFieldGuideTab = useCallback((fieldGuideTab: FieldGuideCollectionTab) => {
    setRouteState((prev) => ({ ...prev, fieldGuideTab }));
  }, []);

  const setFieldGuideDomain = useCallback((domainFilter: DomainId | null) => {
    setRouteState((prev) => ({ ...prev, domainFilter }));
  }, []);

  const setFieldGuideLens = useCallback((fieldGuideLens: FieldGuideViewLens) => {
    setRouteState((prev) => ({ ...prev, fieldGuideLens }));
  }, []);

  // PaleoMap Actions
  const setScrubbedAgeMa = useCallback((ageMa: number) => {
    setRouteState((prev) => ({
      ...prev,
      scrubbedAgeMa: ageMa,
      periodFilter: ageMaToGeologicalPeriod(ageMa),
    }));
  }, []);

  const setPeriodFilter = useCallback((periodFilter: GeologicalPeriodFilter) => {
    if (periodFilter === 'all') {
      setRouteState((prev) => ({
        ...prev,
        periodFilter: 'all',
        scrubbedAgeMa: null,
      }));
      return;
    }
    const [maxAge, minAge] = PERIOD_BOUNDS[periodFilter];
    const midpointAge = Number(((maxAge + minAge) / 2).toFixed(1));
    setRouteState((prev) => ({
      ...prev,
      periodFilter,
      scrubbedAgeMa: midpointAge,
    }));
  }, []);

  const fetchPbdbLocalitiesForFocal = useCallback(() => {
    pbdbAbortRef.current?.abort();
    const controller = new AbortController();
    pbdbAbortRef.current = controller;
    setIsLoadingFocalPbdb(true);

    const cleanName =
      selectedTaxon.scientificName.split('(')[0]?.trim() ?? selectedTaxon.scientificName;
    const isSpecies = selectedTaxon.rank === 'species';
    const strat = selectedTaxon.stratigraphy;

    void fetchPbdbPaleoLocalities(cleanName, controller.signal, {
      earlyAgeMa: strat?.earlyAgeMa ?? 0,
      lateAgeMa: strat?.lateAgeMa ?? 0,
      allowGenusFallback: !isSpecies,
    })
      .then((records) => {
        if (controller.signal.aborted) return;
        const lowerClean = cleanName.toLowerCase();
        const tagged = records.slice(0, 40).map((loc) =>
          !isSpecies || (loc.taxonName ?? '').trim().toLowerCase() === lowerClean
            ? { ...loc, cladeId: selectedTaxon.id }
            : loc,
        );
        setFocalPbdbLocalities(tagged);
        setTopologyRevision((rev) => rev + 1);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
      })
      .finally(() => {
        if (pbdbAbortRef.current === controller) {
          setIsLoadingFocalPbdb(false);
        }
      });
  }, [
    selectedTaxon.id,
    selectedTaxon.rank,
    selectedTaxon.scientificName,
    selectedTaxon.stratigraphy?.earlyAgeMa,
    selectedTaxon.stratigraphy?.lateAgeMa,
  ]);

  const fetchGplatesCoastlinesForAge = useCallback(() => {
    gplatesAbortRef.current?.abort();
    const controller = new AbortController();
    gplatesAbortRef.current = controller;
    setIsLoadingGplates(true);

    const targetAge = Math.min(750, Math.round(effectiveScrubbedAgeMa));
    const coords = collectModernCoordsForGplates();
    const syncKey = `${targetAge}|${coords.length}`;

    void Promise.all([
      fetchGplatesPaleogeography(targetAge, controller.signal),
      fetchGplatesReconstructedPoints(coords, targetAge, controller.signal).catch(
        () => new Map<string, readonly [number, number] | null>(),
      ),
    ])
      .then(([geo, pts]) => {
        if (controller.signal.aborted) return;
        gplatesSyncKeyRef.current = syncKey;
        setGplatesLandPolygons(geo.landPolygons);
        setGplatesLandPaths(geo.landPolygonPaths);
        setGplatesSvgPaths(geo.coastlinePaths);
        setGplatesReconstructedPoints(pts);
        setGplatesAgeMa(geo.ageMa);
        setTopologyRevision((rev) => rev + 1);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
      })
      .finally(() => {
        if (gplatesAbortRef.current === controller) {
          setIsLoadingGplates(false);
        }
      });
  }, [effectiveScrubbedAgeMa, collectModernCoordsForGplates]);

  const selectLocality = useCallback(
    (locality: PaleoLocality) => {
      if (locality.cladeId) {
        const canonical = resolveLegacyTaxonId(locality.cladeId);
        const byCladeId = taxonomyDatabase.getTaxonById(canonical);
        if (byCladeId) {
          selectTaxon(byCladeId, { switchToExplore: true, closeSheet: true });
          return;
        }
      }

      if (typeof locality.taxonName !== 'string' || !locality.taxonName.trim()) {
        return;
      }

      const bySciName = taxonomyDatabase.findTaxonByScientificName(locality.taxonName);
      if (bySciName) {
        selectTaxon(bySciName, { switchToExplore: true, closeSheet: true });
        return;
      }

      const byParam = resolveTaxonIdFromParam(
        locality.taxonName,
        taxonomyDatabase.getTaxaRecord(),
      );
      if (byParam) {
        const resolved = taxonomyDatabase.getTaxonById(byParam);
        if (resolved) {
          selectTaxon(resolved, { switchToExplore: true, closeSheet: true });
          return;
        }
      }

      void onlineTaxonomyService
        .searchOnlineSpecies(locality.taxonName, 5)
        .then((hits) => {
          const topHit = hits[0];
          if (topHit) {
            selectTaxon(topHit, { switchToExplore: true, closeSheet: true });
          }
        })
        .catch(() => {
          // Ignore offline failure
        });
    },
    [selectTaxon],
  );

  const clearLocalCache = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(STORAGE_KEY_ABSORBED);
        window.localStorage.removeItem(LEGACY_STORAGE_KEY_ABSORBED_V1);
        window.localStorage.removeItem(LEGACY_STORAGE_KEY_THUMBNAILS_V1);
        window.localStorage.removeItem(LEGACY_STORAGE_KEY_THUMBNAILS_V2);
        window.localStorage.removeItem(STORAGE_KEY_THUMBNAILS);
      } catch {
        // Ignore storage errors
      }
    }
    clearScientificCache();
    onlineTaxonomyService.clearSessionCaches();
    clearThumbnailCache();
    void clearServiceWorkerRuntimeCaches();
    taxonomyDatabase.clearDynamicCacheForTesting();
    gplatesSyncKeyRef.current = '';
    setGplatesLandPolygons([]);
    setGplatesLandPaths([]);
    setGplatesSvgPaths([]);
    setGplatesReconstructedPoints(new Map());
    setGplatesAgeMa(null);
    setMacrostratInterval(null);
    setFocalPbdbLocalities([]);
    setHorizonPbdbLocalities([]);
    setOnlineSearchResults([]);
    setCompareOnlineResults([]);
    setOtolVerification(null);
    setTopologyRevision((rev) => rev + 1);
  }, []);

  // Stable helper wrappers referencing taxonomyDatabase
  const resolveTaxon = useCallback(
    (id: string): TaxonNode | null => {
      void topologyRevision;
      return resolveCanonicalTaxonOrNull(id);
    },
    [topologyRevision],
  );

  const getChildCount = useCallback(
    (taxonId: string): number => {
      void topologyRevision;
      return taxonomyDatabase.getChildren(taxonId).length;
    },
    [topologyRevision],
  );

  const getChildNodes = useCallback(
    (taxonId: string): readonly TaxonNode[] => {
      void topologyRevision;
      return taxonomyDatabase.getChildren(taxonId);
    },
    [topologyRevision],
  );

  const isCachedTaxon = useCallback(
    (taxonId: string): boolean => {
      void topologyRevision;
      return taxonomyDatabase.isAbsorbedTaxon(taxonId);
    },
    [topologyRevision],
  );

  const isNewlyDiscoveredInSession = useCallback(
    (taxonId: string): boolean => {
      void topologyRevision;
      return taxonomyDatabase.isNewlyDiscoveredInSession(taxonId);
    },
    [topologyRevision],
  );

  const provenanceLedger = useMemo(() => {
    void topologyRevision;
    return getProvenanceLedger().slice();
  }, [topologyRevision]);

  const allowedHosts = useMemo(
    () => Array.from(ALLOWED_SCIENTIFIC_HOSTS),
    [],
  );

  return {
    routeState,
    activeMode: routeState.mode,
    activeSheet: routeState.activeSheet,
    selectedTaxon,
    parentTaxon,
    directChildren,
    sisterTaxa,
    ancestrySteps,
    isLoadingDetails,
    canNavigateBack: navigationHistory.length > 1,
    navigationHistory,
    isInlinePaleoMapOpen,

    discoveredIds,
    bookmarkedIds,
    isFocalBookmarked: bookmarkedIds.has(selectedTaxon.id),
    allTaxa,
    featuredTaxa,

    journeys: EVOLUTIONARY_JOURNEYS,
    leaps: EVOLUTIONARY_LEAPS,
    canonicalSplits: CANONICAL_SPLITS,
    activeJourney,
    activeJourneyStepIndex: routeState.activeJourneyStep,

    challenges: WHOS_CLOSER_CHALLENGES,
    gameState,

    searchQuery,
    typeaheadResults,
    allSearchResults,
    onlineSearchResults,
    showAllResultsModal,
    isSearchingOnline,
    searchDomainFilter,
    searchExtinctFilter,
    searchBookmarkedOnly,

    mrcaComparison,
    compareSearchQuery,
    compareSearchResults,
    isSearchingCompareOnline,
    isResolvingCompareTarget,
    otolVerification,
    isVerifyingOtol,

    effectiveScrubbedAgeMa,
    periodFilter: routeState.periodFilter,
    showContemporaries,
    isAtlasScrubbing,
    descendantTaxonIds,
    liveLocalities,
    gplatesLandPolygons,
    gplatesLandPaths,
    gplatesSvgPaths,
    gplatesReconstructedPoints,
    gplatesAgeMa,
    macrostratInterval,
    isLoadingPbdb: isLoadingFocalPbdb || isLoadingHorizonPbdb,
    isLoadingGplates,

    provenanceLedger,
    allowedHosts,
    seedTaxonCount: taxonomyDatabase.getSeedTaxonCount(),
    absorbedTaxonCount: taxonomyDatabase.getAbsorbedCount(),

    resolveTaxon,
    getChildCount,
    getChildNodes,
    isCachedTaxon,
    isAbsorbedTaxon: isCachedTaxon,
    isNewlyDiscoveredInSession,

    setMode,
    openSheet,
    dismissSheet,
    toggleInlinePaleoMap,
    openPaleoMapFromExplore,
    selectTaxon,
    selectFromHistoryIndex,
    handleBackNavigation,
    toggleFocalBookmark,
    selectRandomUndiscovered,

    setSearchQuery: setSearchQueryState,
    openShowAllResults: () => setShowAllResultsModal(true),
    dismissShowAllResults: () => setShowAllResultsModal(false),
    setSearchDomainFilter,
    setSearchExtinctFilter,
    toggleSearchBookmarkedFilter: () => setSearchBookmarkedOnly((prev) => !prev),
    clearSearchFilters: () => {
      setSearchDomainFilter(null);
      setSearchExtinctFilter(null);
      setSearchBookmarkedOnly(false);
    },

    openCompareModal,
    openCompareWithPair,
    setCompareSearchQuery: setCompareSearchQueryState,
    selectCompareTarget,
    swapComparedTaxa,
    verifyOtolMrca,

    startJourney,
    previousJourneyStep: () => navigateJourneyStep(-1),
    nextJourneyStep: () => navigateJourneyStep(1),
    exitJourney,
    selectLeapClade,

    answerGameChallenge,
    nextGameChallenge,

    setFieldGuideTab,
    setFieldGuideDomain,
    setFieldGuideLens,

    setScrubbedAgeMa,
    setPeriodFilter,
    toggleShowContemporaries: () => setShowContemporaries((prev) => !prev),
    setAtlasScrubbing: setIsAtlasScrubbing,
    fetchPbdbLocalitiesForFocal,
    fetchGplatesCoastlinesForAge,
    selectLocality,
    clearLocalCache,
  };
}
