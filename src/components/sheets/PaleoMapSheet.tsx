import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import type { TaxonNode } from '../../domain/contracts.ts';
import {
  PERIOD_BOUNDS,
  ageMaToSlider,
  getTaxonTemporalStatus,
  sliderToAgeMa,
} from '../../domain/geochronology.ts';
import {
  clampAtlasCenter,
  computeAtlasViewBox,
  type AtlasViewBox,
} from '../../domain/paleoProjection.ts';
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';
import {
  getTaxonMapDefaultAgeMa,
  toCladeTemporalShape,
} from '../../domain/urlState.ts';
import { recordDiagnosticBreadcrumb } from '../../services/crashDiagnostics.ts';
import type {
  GplatesLandPolygon,
  MacrostratIntervalSummary,
} from '../../services/scientificApiClient.ts';
import type {
  GeologicalPeriodFilter,
  PaleoLocality,
} from '../../types/lineage.ts';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  buildDriftArcSvgPath,
  clusterProjectedLocalities,
  getBiomeFillForLatitude,
  getPaleogeographyEraData,
  selectMapLocalitiesForView,
  type MapPinState,
  type MapPresentationContext,
} from '../../views/paleoOutlines.ts';

export interface PaleoMapSheetProps {
  focalTaxon: TaxonNode;
  scrubbedAgeMa: number;
  periodFilter: GeologicalPeriodFilter;
  liveLocalities: readonly PaleoLocality[];
  descendantTaxonIds?: ReadonlySet<string>;
  showContemporaries?: boolean;
  gplatesLandPolygons?: readonly GplatesLandPolygon[];
  gplatesLandPaths?: readonly string[];
  gplatesSvgPaths: readonly string[];
  gplatesReconstructedPoints?: ReadonlyMap<string, readonly [number, number] | null>;
  gplatesAgeMa: number | null;
  macrostratInterval?: MacrostratIntervalSummary | null;
  isLoadingPbdb?: boolean;
  isLoadingGplates?: boolean;
  isInlinePanel?: boolean;
  onScrubAgeChange: (ageMa: number) => void;
  onPeriodFilterChange: (period: GeologicalPeriodFilter) => void;
  onToggleContemporaries?: () => void;
  onScrubInteractionChange?: (isScrubbing: boolean) => void;
  onFetchPbdbLocalities: () => void;
  onFetchGplatesCoastlines: () => void;
  onSelectLocality: (locality: PaleoLocality) => void;
  onDismiss?: () => void;
}

const PERIOD_OPTIONS = Object.keys(PERIOD_BOUNDS) as GeologicalPeriodFilter[];

const ICS_STRIP_SEGMENTS: readonly {
  readonly label: string;
  readonly startMa: number;
  readonly endMa: number;
  readonly color: string;
}[] = [
  { label: 'Precambrian', startMa: 4200, endMa: 541, color: '#AE027E' },
  { label: 'Cambrian', startMa: 541, endMa: 485, color: '#7FA056' },
  { label: 'Ord-Sil', startMa: 485, endMa: 419, color: '#B3E1B6' },
  { label: 'Devonian', startMa: 419, endMa: 358.9, color: '#CB8C37' },
  { label: 'Carboniferous', startMa: 358.9, endMa: 298.9, color: '#67A599' },
  { label: 'Permian', startMa: 298.9, endMa: 251.9, color: '#F04028' },
  { label: 'Triassic', startMa: 251.9, endMa: 201.4, color: '#812B92' },
  { label: 'Jurassic', startMa: 201.4, endMa: 145.0, color: '#34B2C9' },
  { label: 'Cretaceous', startMa: 145.0, endMa: 66.0, color: '#7FC64E' },
  { label: 'Paleo-Neo', startMa: 66.0, endMa: 2.58, color: '#FD9A52' },
  { label: 'Quaternary', startMa: 2.58, endMa: 0.0, color: '#FFE619' },
];

interface PaleoMapInnerProps {
  headingId: string;
  focalTaxon: TaxonNode;
  scrubbedAgeMa: number;
  periodFilter: GeologicalPeriodFilter;
  liveLocalities: readonly PaleoLocality[];
  descendantTaxonIds?: ReadonlySet<string>;
  showContemporariesProp?: boolean;
  gplatesLandPolygons: readonly GplatesLandPolygon[];
  gplatesLandPaths: readonly string[];
  gplatesSvgPaths: readonly string[];
  gplatesReconstructedPoints?: ReadonlyMap<string, readonly [number, number] | null>;
  gplatesAgeMa: number | null;
  macrostratInterval: MacrostratIntervalSummary | null;
  isLoadingPbdb: boolean;
  isLoadingGplates: boolean;
  isInlinePanel: boolean;
  isMapFullscreen: boolean;
  onEnterFullscreen: () => void;
  onExitFullscreen: () => void;
  onToggleFullscreen: () => void;
  onScrubAgeChange: (ageMa: number) => void;
  onPeriodFilterChange: (period: GeologicalPeriodFilter) => void;
  onToggleContemporaries?: () => void;
  onScrubInteractionChange?: (isScrubbing: boolean) => void;
  onFetchPbdbLocalities: () => void;
  onFetchGplatesCoastlines: () => void;
  onSelectLocality: (locality: PaleoLocality) => void;
  onDismiss?: () => void;
}

const EMPTY_GPLATES_POINTS: ReadonlyMap<string, readonly [number, number] | null> = new Map();

function formatCoord(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lng).toFixed(1)}°${ew}`;
}

function getPinStateTag(pinState: MapPinState): { label: string; className: string } {
  switch (pinState) {
    case 'focal-living':
      return { label: 'Extinction / Living Horizon', className: 'is-focal' };
    case 'tracked-fossil':
      return { label: 'Tracked Fossil (Drifting)', className: 'is-tracked' };
    case 'modern-dig-site':
      return { label: 'Modern Found Location', className: 'is-dig-site' };
    case 'contemporary':
      return { label: 'Contemporary', className: '' };
  }
}

function clientToSvg(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  box: AtlasViewBox,
): { svgX: number; svgY: number; scalePx: number } {
  const scalePx = Math.min(rect.width / box.viewW, rect.height / box.viewH);
  const offsetX = (rect.width - box.viewW * scalePx) / 2;
  const offsetY = (rect.height - box.viewH * scalePx) / 2;
  return {
    svgX: box.viewX + (clientX - rect.left - offsetX) / scalePx,
    svgY: box.viewY + (clientY - rect.top - offsetY) / scalePx,
    scalePx,
  };
}

function PaleoMapInnerContent({
  headingId,
  focalTaxon,
  scrubbedAgeMa,
  periodFilter,
  liveLocalities,
  descendantTaxonIds,
  showContemporariesProp,
  gplatesLandPolygons,
  gplatesLandPaths,
  gplatesSvgPaths,
  gplatesReconstructedPoints = EMPTY_GPLATES_POINTS,
  gplatesAgeMa,
  macrostratInterval,
  isLoadingPbdb,
  isLoadingGplates,
  isInlinePanel,
  isMapFullscreen,
  onEnterFullscreen,
  onExitFullscreen,
  onToggleFullscreen,
  onScrubAgeChange,
  onPeriodFilterChange,
  onToggleContemporaries,
  onScrubInteractionChange,
  onFetchPbdbLocalities,
  onFetchGplatesCoastlines,
  onSelectLocality,
  onDismiss,
}: PaleoMapInnerProps): ReactElement {
  const sliderId = useId();
  const periodSelectId = useId();
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [localShowContemporaries, setLocalShowContemporaries] = useState(false);
  const effectiveShowContemporaries = showContemporariesProp ?? localShowContemporaries;
  const [showDriftVectors, setShowDriftVectors] = useState(true);
  const [useGplatesLayer, setUseGplatesLayer] = useState(true);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isScrubSettling, setIsScrubSettling] = useState(false);
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useState<string | null>(null);
  const [fullscreenInspectorOpen, setFullscreenInspectorOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [viewCenter, setViewCenter] = useState<{ cx: number; cy: number }>({
    cx: MAP_WIDTH / 2,
    cy: MAP_HEIGHT / 2,
  });
  const [containerAspect, setContainerAspect] = useState(MAP_WIDTH / MAP_HEIGHT);

  const isSliderPointerDownRef = useRef(false);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSettleTimer = useCallback((): void => {
    if (settleTimerRef.current !== null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const scheduleScrubSettle = useCallback((): void => {
    clearSettleTimer();
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      if (!isSliderPointerDownRef.current) {
        setIsScrubSettling(false);
      }
    }, 260);
  }, [clearSettleTimer]);

  useEffect(() => {
    return () => {
      clearSettleTimer();
      onScrubInteractionChange?.(false);
    };
  }, [clearSettleTimer, onScrubInteractionChange]);

  const handleSliderPointerDown = useCallback((): void => {
    isSliderPointerDownRef.current = true;
    clearSettleTimer();
    setIsScrubSettling(true);

    if (typeof window === 'undefined') return;
    const handlePointerRelease = (): void => {
      if (!isSliderPointerDownRef.current) return;
      isSliderPointerDownRef.current = false;
      window.removeEventListener('pointerup', handlePointerRelease);
      window.removeEventListener('pointercancel', handlePointerRelease);
      window.removeEventListener('blur', handlePointerRelease);
      scheduleScrubSettle();
    };
    window.addEventListener('pointerup', handlePointerRelease);
    window.addEventListener('pointercancel', handlePointerRelease);
    window.addEventListener('blur', handlePointerRelease);
  }, [clearSettleTimer, scheduleScrubSettle]);

  const handleToggleContemporaries = useCallback((): void => {
    recordDiagnosticBreadcrumb('paleomap_toggle_contemporaries', {
      next: !effectiveShowContemporaries,
      ageMa: scrubbedAgeMa,
    });
    if (onToggleContemporaries) {
      onToggleContemporaries();
    } else {
      setLocalShowContemporaries((prev) => !prev);
    }
  }, [effectiveShowContemporaries, onToggleContemporaries, scrubbedAgeMa]);

  const isActivelyMoving = isScrubSettling || isAnimating;

  useEffect(() => {
    onScrubInteractionChange?.(isActivelyMoving);
  }, [isActivelyMoving, onScrubInteractionChange]);

  const maxZoom = isMapFullscreen ? 6 : 4;
  const activeAspect = isMapFullscreen ? containerAspect : MAP_WIDTH / MAP_HEIGHT;

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const tapCandidateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    hadMultiTouch: boolean;
  } | null>(null);
  const lastFullscreenTapRef = useRef<{ ts: number; x: number; y: number } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorSvgX: number;
    anchorSvgY: number;
  } | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startCx: number;
    startCy: number;
  } | null>(null);
  const ageRef = useRef(scrubbedAgeMa);
  ageRef.current = scrubbedAgeMa;

  // Track live container aspect ratio while in fullscreen so portrait phones fill vertically when zoomed
  useEffect(() => {
    if (!isMapFullscreen) {
      setContainerAspect(MAP_WIDTH / MAP_HEIGHT);
      setZoom((prev) => (prev > 4 ? 4 : prev));
      return;
    }
    setFullscreenInspectorOpen(selectedOccurrenceId !== null);
    const wrap = canvasWrapRef.current;
    if (!wrap) return;

    const updateAspect = (): void => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerAspect(rect.width / rect.height);
      }
    };
    updateAspect();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateAspect);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [isMapFullscreen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Time-lapse drift animation toward 0 Ma
  useEffect(() => {
    if (!isAnimating || typeof window === 'undefined') return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number): void => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const currentAge = ageRef.current;
      if (currentAge <= 0.05) {
        onScrubAgeChange(0);
        setIsAnimating(false);
        return;
      }
      // Adaptive step: faster across deep Precambrian, gentler across Phanerozoic
      const currentSlider = ageMaToSlider(currentAge);
      const nextSlider = Math.min(1000, currentSlider + dtSec * 42);
      const nextAge = nextSlider >= 999.5 ? 0 : sliderToAgeMa(nextSlider);
      if (Math.abs(nextAge - currentAge) >= 0.05 || nextAge === 0) {
        onScrubAgeChange(nextAge);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isAnimating, onScrubAgeChange]);

  const hasGplatesLand = gplatesLandPolygons.length > 0 || gplatesLandPaths.length > 0;
  const hasGplatesGeometry = hasGplatesLand || gplatesSvgPaths.length > 0;
  const hdVisible =
    useGplatesLayer &&
    !isActivelyMoving &&
    gplatesAgeMa !== null &&
    scrubbedAgeMa <= 750 &&
    Math.abs(gplatesAgeMa - Math.round(scrubbedAgeMa)) <= 1 &&
    hasGplatesGeometry;
  const showGplatesSyncPill =
    useGplatesLayer && isLoadingGplates && !isActivelyMoving && scrubbedAgeMa <= 750;

  const eraData = useMemo(
    () =>
      getPaleogeographyEraData(scrubbedAgeMa, {
        fadeOfflineLandmasses: hdVisible && hasGplatesLand,
        separateLabelsLayer: true,
        hdReconstructedPoints: hdVisible ? gplatesReconstructedPoints : undefined,
        showBiomes: true,
        showGraticule: true,
      }),
    [scrubbedAgeMa, hdVisible, hasGplatesLand, gplatesReconstructedPoints],
  );
  const eraSvgMarkup = useMemo(
    () => ({ __html: eraData.svgContent }),
    [eraData.svgContent],
  );
  const eraLabelsMarkup = useMemo(
    () => ({ __html: eraData.labelsSvgContent }),
    [eraData.labelsSvgContent],
  );

  const cladeShape = useMemo(() => toCladeTemporalShape(focalTaxon), [focalTaxon]);
  const temporalStatus = getTaxonTemporalStatus(cladeShape, {
    periodFilter: 'all',
    scrubbedAgeMa,
  });
  const focalSnapAgeMa = useMemo(
    () => getTaxonMapDefaultAgeMa(focalTaxon),
    [focalTaxon],
  );
  const sliderValue = ageMaToSlider(scrubbedAgeMa);

  const sliderStyle = {
    '--attr-min': '0',
    '--attr-max': '1000',
    '--control-value': String(sliderValue),
  } as CSSProperties;

  const presentation = useMemo<MapPresentationContext>(
    () =>
      hdVisible
        ? { mode: 'gplates-hd', reconstructedPoints: gplatesReconstructedPoints }
        : { mode: 'offline' },
    [hdVisible, gplatesReconstructedPoints],
  );

  const selectedItems = useMemo(
    () =>
      selectMapLocalitiesForView(liveLocalities, {
        scrubbedAgeMa,
        focalTaxon,
        focalEarlyAgeMa: cladeShape.stratigraphy.earlyAgeMa,
        focalLateAgeMa: cladeShape.stratigraphy.lateAgeMa,
        descendantTaxonIds,
        showContemporaries: effectiveShowContemporaries,
        presentation,
      }),
    [
      liveLocalities,
      scrubbedAgeMa,
      focalTaxon,
      cladeShape.stratigraphy.earlyAgeMa,
      cladeShape.stratigraphy.lateAgeMa,
      descendantTaxonIds,
      effectiveShowContemporaries,
      presentation,
    ],
  );

  const focalItemsCount = useMemo(
    () => selectedItems.filter((i) => i.isFocalMatch).length,
    [selectedItems],
  );
  const contemporaryCount = useMemo(
    () => selectedItems.filter((i) => i.pinState === 'contemporary').length,
    [selectedItems],
  );

  const availableContemporariesCount = useMemo(() => {
    if (effectiveShowContemporaries) return contemporaryCount;
    return selectMapLocalitiesForView(liveLocalities, {
      scrubbedAgeMa,
      focalTaxon,
      focalEarlyAgeMa: cladeShape.stratigraphy.earlyAgeMa,
      focalLateAgeMa: cladeShape.stratigraphy.lateAgeMa,
      descendantTaxonIds,
      showContemporaries: true,
      presentation,
    }).filter((i) => i.pinState === 'contemporary').length;
  }, [
    effectiveShowContemporaries,
    contemporaryCount,
    liveLocalities,
    scrubbedAgeMa,
    focalTaxon,
    cladeShape.stratigraphy.earlyAgeMa,
    cladeShape.stratigraphy.lateAgeMa,
    descendantTaxonIds,
    presentation,
  ]);

  const clusters = useMemo(
    () =>
      clusterProjectedLocalities(
        selectedItems,
        zoom >= 2.5 ? 8 : zoom >= 1.5 ? 12 : 16,
        zoom >= 2 ? 14 : 8,
      ),
    [selectedItems, zoom],
  );

  const activeItem = useMemo(() => {
    if (selectedOccurrenceId) {
      const found = selectedItems.find(
        (i) => i.locality.occurrenceId === selectedOccurrenceId,
      );
      if (found) return found;
    }
    return selectedItems[0] ?? null;
  }, [selectedOccurrenceId, selectedItems]);

  const activeCluster = useMemo(() => {
    if (!activeItem) return null;
    return (
      clusters.find((c) =>
        c.members.some((m) => m.locality.occurrenceId === activeItem.locality.occurrenceId),
      ) ?? null
    );
  }, [activeItem, clusters]);

  const driftArcPath = useMemo(() => {
    if (!showDriftVectors || !activeItem || activeItem.projected.driftKm < 120) return '';
    return buildDriftArcSvgPath(
      activeItem.projected.paleoX,
      activeItem.projected.paleoY,
      activeItem.projected.modernX,
      activeItem.projected.modernY,
    );
  }, [showDriftVectors, activeItem]);

  const isPreOrigin = scrubbedAgeMa > cladeShape.stratigraphy.earlyAgeMa + 0.05 && focalItemsCount === 0;
  const earlyMa = cladeShape.stratigraphy.earlyAgeMa;
  const lateMa = cladeShape.stratigraphy.lateAgeMa;

  const phaseStatusText = useMemo(() => {
    const name = getTaxonDisplayName(focalTaxon);
    if (isPreOrigin) {
      return `⏳ Before ${name} evolved (appears ~${earlyMa} Ma)`;
    }
    if (focalTaxon.isExtinct && lateMa > 0 && Math.abs(scrubbedAgeMa - lateMa) <= 0.15) {
      return `☄️ Extinction Horizon (${lateMa} Ma) — scrub right toward 0 Ma to track buried fossils to modern found sites`;
    }
    if (focalTaxon.isExtinct && scrubbedAgeMa <= 0.02) {
      return `⛏️ Present Day (0 Ma) — modern found / excavation locations of ${name}`;
    }
    if (focalTaxon.isExtinct && scrubbedAgeMa < lateMa - 0.15) {
      return `🦴 Tracking buried ${name} fossils across drifting plates toward present-day found locations`;
    }
    return `● ${name} living range (${earlyMa}–${lateMa} Ma)`;
  }, [focalTaxon, isPreOrigin, earlyMa, lateMa, scrubbedAgeMa]);

  const focalStartSlider = ageMaToSlider(cladeShape.stratigraphy.earlyAgeMa);
  const focalEndSlider = ageMaToSlider(cladeShape.stratigraphy.lateAgeMa);
  const focalBandLeftPct = (Math.min(focalStartSlider, focalEndSlider) / 1000) * 100;
  const focalBandWidthPct = Math.max(
    1.2,
    (Math.abs(focalEndSlider - focalStartSlider) / 1000) * 100,
  );

  const viewBox = computeAtlasViewBox(zoom, viewCenter, activeAspect);
  const { viewX, viewY, viewW, viewH } = viewBox;
  const viewBoxStr = `${viewX.toFixed(1)} ${viewY.toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}`;
  const markerScale = 1 / Math.sqrt(zoom);

  const viewBoxRef = useRef<AtlasViewBox>(viewBox);
  viewBoxRef.current = viewBox;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const maxZoomRef = useRef(maxZoom);
  maxZoomRef.current = maxZoom;
  const activeAspectRef = useRef(activeAspect);
  activeAspectRef.current = activeAspect;

  const activeIcsColor = macrostratInterval?.color ?? eraData.icsColorHex;
  const activeStageText = macrostratInterval?.name ?? eraData.icsStageLabel;
  const taxonShortName = focalTaxon.scientificName.split('(')[0]?.trim().split(' ')[0] ?? focalTaxon.scientificName;

  const applyZoomAtClientPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number): void => {
      const safeRaw = Number.isFinite(nextZoomRaw) ? nextZoomRaw : 1;
      const limit = maxZoomRef.current;
      const nextZoom = Math.max(1, Math.min(limit, Number(safeRaw.toFixed(2))));
      if (nextZoom === 1) {
        setZoom(1);
        setViewCenter({ cx: MAP_WIDTH / 2, cy: MAP_HEIGHT / 2 });
        return;
      }

      const svgEl = svgRef.current;
      if (
        svgEl &&
        clientX !== undefined &&
        clientY !== undefined &&
        Number.isFinite(clientX) &&
        Number.isFinite(clientY)
      ) {
        const rect = svgEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const curBox = viewBoxRef.current;
          const anchor = clientToSvg(clientX, clientY, rect, curBox);
          const nextBox = computeAtlasViewBox(
            nextZoom,
            { cx: curBox.cx, cy: curBox.cy },
            activeAspectRef.current,
          );
          const nextScalePx = Math.min(rect.width / nextBox.viewW, rect.height / nextBox.viewH);
          const nextOffsetX = (rect.width - nextBox.viewW * nextScalePx) / 2;
          const nextOffsetY = (rect.height - nextBox.viewH * nextScalePx) / 2;
          const fracX = (clientX - rect.left - nextOffsetX) / (nextBox.viewW * nextScalePx);
          const fracY = (clientY - rect.top - nextOffsetY) / (nextBox.viewH * nextScalePx);
          const desiredCx = anchor.svgX + (0.5 - fracX) * nextBox.viewW;
          const desiredCy = anchor.svgY + (0.5 - fracY) * nextBox.viewH;
          setZoom(nextZoom);
          setViewCenter(clampAtlasCenter(desiredCx, desiredCy, nextBox.viewW, nextBox.viewH));
          return;
        }
      }

      const nextBox = computeAtlasViewBox(nextZoom, viewBoxRef.current, activeAspectRef.current);
      setZoom(nextZoom);
      setViewCenter({ cx: nextBox.cx, cy: nextBox.cy });
    },
    [],
  );

  // Desktop wheel zoom (always active in fullscreen, or with Ctrl/Meta pinch-wheel outside fullscreen)
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const handleWheel = (e: WheelEvent): void => {
      if (!isMapFullscreen && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0025);
      applyZoomAtClientPoint(zoomRef.current * factor, e.clientX, e.clientY);
    };
    svgEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      svgEl.removeEventListener('wheel', handleWheel);
    };
  }, [isMapFullscreen, applyZoomAtClientPoint]);

  const handleZoomChange = (nextZoomRaw: number): void => {
    const safeRaw = Number.isFinite(nextZoomRaw) ? nextZoomRaw : 1;
    const nextZoom = Math.max(1, Math.min(maxZoom, Number(safeRaw.toFixed(2))));
    recordDiagnosticBreadcrumb('paleomap_zoom', {
      from: zoom,
      to: nextZoom,
      ageMa: scrubbedAgeMa,
      gplatesFresh: hdVisible,
      fullscreen: isMapFullscreen,
      clusters: clusters.length,
    });
    applyZoomAtClientPoint(nextZoom);
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if ((e.target as Element | null)?.closest?.('[data-pin-interactive="true"]')) {
      return;
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore Android Chrome multi-touch pointer capture races
    }

    const pointerCount = activePointersRef.current.size;
    if (pointerCount === 1) {
      tapCandidateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        hadMultiTouch: false,
      };
      if (zoomRef.current > 1) {
        panRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startCx: viewBoxRef.current.cx,
          startCy: viewBoxRef.current.cy,
        };
      }
    } else if (pointerCount === 2) {
      if (tapCandidateRef.current) {
        tapCandidateRef.current.hadMultiTouch = true;
      }
      panRef.current = null;
      const pts = Array.from(activePointersRef.current.values());
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const startDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const rect = e.currentTarget.getBoundingClientRect();
      if (startDist > 6 && rect.width > 0 && rect.height > 0) {
        const midX = (p0.x + p1.x) / 2;
        const midY = (p0.y + p1.y) / 2;
        const anchor = clientToSvg(midX, midY, rect, viewBoxRef.current);
        pinchRef.current = {
          startDist,
          startZoom: zoomRef.current,
          anchorSvgX: anchor.svgX,
          anchorSvgY: anchor.svgY,
        };
      }
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const rect = e.currentTarget.getBoundingClientRect();
    if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) {
      return;
    }

    if (activePointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (dist > 4 && pinchRef.current.startDist > 4) {
        const midX = (p0.x + p1.x) / 2;
        const midY = (p0.y + p1.y) / 2;
        const rawZoom = pinchRef.current.startZoom * (dist / pinchRef.current.startDist);
        const nextZoom = Math.max(1, Math.min(maxZoomRef.current, Number(rawZoom.toFixed(2))));
        const nextBox = computeAtlasViewBox(
          nextZoom,
          { cx: viewBoxRef.current.cx, cy: viewBoxRef.current.cy },
          activeAspectRef.current,
        );
        const nextScalePx = Math.min(rect.width / nextBox.viewW, rect.height / nextBox.viewH);
        const nextOffsetX = (rect.width - nextBox.viewW * nextScalePx) / 2;
        const nextOffsetY = (rect.height - nextBox.viewH * nextScalePx) / 2;
        const fracX = (midX - rect.left - nextOffsetX) / (nextBox.viewW * nextScalePx);
        const fracY = (midY - rect.top - nextOffsetY) / (nextBox.viewH * nextScalePx);
        const desiredCx = pinchRef.current.anchorSvgX + (0.5 - fracX) * nextBox.viewW;
        const desiredCy = pinchRef.current.anchorSvgY + (0.5 - fracY) * nextBox.viewH;
        setZoom(nextZoom);
        setViewCenter(clampAtlasCenter(desiredCx, desiredCy, nextBox.viewW, nextBox.viewH));
      }
      return;
    }

    const pan = panRef.current;
    if (activePointersRef.current.size === 1 && pan && pan.pointerId === e.pointerId && zoomRef.current > 1) {
      const box = viewBoxRef.current;
      const scalePx = Math.min(rect.width / box.viewW, rect.height / box.viewH);
      if (scalePx > 0) {
        const dxSvg = (e.clientX - pan.startX) / scalePx;
        const dySvg = (e.clientY - pan.startY) / scalePx;
        setViewCenter(clampAtlasCenter(pan.startCx - dxSvg, pan.startCy - dySvg, box.viewW, box.viewH));
      }
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>): void => {
    const hadPointer = activePointersRef.current.delete(e.pointerId);
    if (hadPointer) {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore already-released pointer IDs on Android Chrome
      }
    }

    const tap = tapCandidateRef.current;
    if (e.type === 'pointerup' && tap && tap.pointerId === e.pointerId) {
      const travel = Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY);
      if (!tap.hadMultiTouch && travel < 6) {
        if (!isMapFullscreen) {
          recordDiagnosticBreadcrumb('paleomap_tap_fullscreen', { ageMa: scrubbedAgeMa });
          onEnterFullscreen();
        } else {
          const now = Date.now();
          const prev = lastFullscreenTapRef.current;
          if (prev && now - prev.ts < 300 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 24) {
            lastFullscreenTapRef.current = null;
            const targetZoom =
              zoomRef.current < 2.5
                ? Math.min(maxZoomRef.current, Number((zoomRef.current * 1.8).toFixed(2)))
                : 1;
            applyZoomAtClientPoint(targetZoom, e.clientX, e.clientY);
          } else {
            lastFullscreenTapRef.current = { ts: now, x: e.clientX, y: e.clientY };
          }
        }
      }
      tapCandidateRef.current = null;
    } else if (e.type === 'pointercancel' && tap && tap.pointerId === e.pointerId) {
      tapCandidateRef.current = null;
    }

    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (activePointersRef.current.size === 1 && zoomRef.current > 1) {
      const [remId, remPos] = activePointersRef.current.entries().next().value as [
        number,
        { x: number; y: number },
      ];
      panRef.current = {
        pointerId: remId,
        startX: remPos.x,
        startY: remPos.y,
        startCx: viewBoxRef.current.cx,
        startCy: viewBoxRef.current.cy,
      };
    } else if (activePointersRef.current.size === 0) {
      panRef.current = null;
    }
  };

  return (
    <div
      className={`paleomap-surface${isInlinePanel ? ' is-inline' : ''}${
        isMapFullscreen ? ' is-map-fullscreen' : ''
      }`}
    >
      {/* Header & Stratigraphic Telemetry */}
      <header className="paleomap-header">
        <div className="paleomap-header-main">
          <h1 id={headingId} className="paleomap-title">
            🗺️ 2D Paleogeographic Atlas • {scrubbedAgeMa} Ma
          </h1>
          <div className="paleomap-meta-row">
            <span
              className="paleomap-ics-badge"
              style={{ borderColor: activeIcsColor }}
              title="International Commission on Stratigraphy stage color"
            >
              <span
                className="paleomap-ics-swatch"
                style={{ backgroundColor: activeIcsColor }}
                aria-hidden="true"
              />
              {activeStageText}
            </span>
            <span className="paleomap-meta-pill">{eraData.climateState}</span>
            <span className="paleomap-meta-pill">{eraData.seaLevelLabel}</span>
          </div>
          <div className="paleomap-meta-row">
            <span>
              <strong className="paleomap-focal-name">{getTaxonDisplayName(focalTaxon)}</strong> (
              {cladeShape.stratigraphy.earlyAgeMa}–{cladeShape.stratigraphy.lateAgeMa} Ma)
            </span>
            <span
              data-testid="paleomap_temporal_badge"
              className={`paleomap-temporal-badge is-${temporalStatus.status}`}
              title={temporalStatus.label}
            >
              {temporalStatus.shortBadge}
            </span>
          </div>
        </div>

        {isMapFullscreen ? (
          <button
            type="button"
            onClick={onExitFullscreen}
            aria-label="Exit Fullscreen Map"
            data-testid="paleomap_exit_fullscreen_button"
            className="paleomap-close-btn paleomap-exit-fs-btn"
          >
            ✕ Exit
          </button>
        ) : (
          onDismiss &&
          !isInlinePanel && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Close Paleogeography Map"
              data-testid="close_paleomap_button"
              className="paleomap-close-btn"
            >
              ✕
            </button>
          )
        )}
      </header>

      {/* Deep-Time Scrubber (slider stays permanently mounted to preserve pointer capture) */}
      <div className="paleomap-scrubber-card">
        <div className="paleomap-scrubber-header">
          <label htmlFor={sliderId} className="paleomap-scrubber-label">
            Deep-Time Horizon: <strong>{scrubbedAgeMa} Ma</strong> ({eraData.epochLabel})
          </label>

          <div className="paleomap-period-wrap">
            <label htmlFor={periodSelectId} className="paleomap-period-label">
              Period:
            </label>
            <select
              id={periodSelectId}
              value={periodFilter}
              onChange={(e) => {
                setIsAnimating(false);
                onPeriodFilterChange(e.target.value as GeologicalPeriodFilter);
              }}
              data-testid="paleomap_period_select"
              className="paleomap-period-select"
            >
              {PERIOD_OPTIONS.map((period) => (
                <option key={period} value={period}>
                  {period === 'all' ? 'All Periods (4,200–0 Ma)' : period}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="paleomap-slider-row">
          <span className="paleomap-slider-bound">4,200 Ma</span>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={1000}
            step={1}
            value={sliderValue}
            style={sliderStyle}
            onPointerDown={handleSliderPointerDown}
            onChange={(e) => {
              setIsAnimating(false);
              setIsScrubSettling(true);
              const nextAge = sliderToAgeMa(Number(e.target.value));
              onScrubAgeChange(nextAge);
              if (!isSliderPointerDownRef.current) {
                scheduleScrubSettle();
              }
            }}
            aria-label="Geological time scrubber from 4,200 Ma to 0 Ma"
            aria-valuetext={`${scrubbedAgeMa} million years ago, ${eraData.epochLabel}`}
            data-testid="paleomap_age_slider"
            className="paleomap-range-input"
          />
          <span className="paleomap-slider-bound">0 Ma</span>
        </div>

        {/* ICS Stratigraphic Color Strip + Focal Taxon Lifespan Range */}
        <div className="paleomap-ics-strip-wrap" aria-hidden="true">
          <div className="paleomap-ics-strip">
            {ICS_STRIP_SEGMENTS.map((seg) => {
              const left = (ageMaToSlider(seg.startMa) / 1000) * 100;
              const right = (ageMaToSlider(seg.endMa) / 1000) * 100;
              return (
                <span
                  key={seg.label}
                  className="paleomap-ics-strip-seg"
                  style={{
                    left: `${left}%`,
                    width: `${Math.max(0.5, right - left)}%`,
                    backgroundColor: seg.color,
                  }}
                  title={`${seg.label} (${seg.startMa}–${seg.endMa} Ma)`}
                />
              );
            })}
            <span
              className="paleomap-focal-lifespan-bar"
              style={{
                left: `${focalBandLeftPct}%`,
                width: `${focalBandWidthPct}%`,
              }}
            />
          </div>
          <div className="paleomap-strip-legend">
            <span>ICS Timescale</span>
            <span>▮ {getTaxonDisplayName(focalTaxon)} lifespan</span>
          </div>
        </div>

        <div
          className={`paleomap-phase-status is-${temporalStatus.status}`}
          data-testid="paleomap_phase_status"
          role="status"
          aria-live="polite"
        >
          {phaseStatusText}
        </div>

        <div className="paleomap-playback-row">
          <button
            type="button"
            className={`paleomap-chip-btn${isAnimating ? ' is-active' : ''}`}
            onClick={() => {
              if (!isAnimating && scrubbedAgeMa <= 0.1) {
                onScrubAgeChange(focalSnapAgeMa > 0.5 ? focalSnapAgeMa : 541);
              }
              setIsAnimating((prev) => !prev);
            }}
            data-testid="paleomap_animate_button"
          >
            {isAnimating ? '⏸ Pause Drift' : '▶ Animate Drift'}
          </button>

          {Math.abs(scrubbedAgeMa - focalSnapAgeMa) > 0.25 && (
            <button
              type="button"
              className="paleomap-chip-btn"
              onClick={() => {
                setIsAnimating(false);
                onScrubAgeChange(focalSnapAgeMa);
              }}
              data-testid="paleomap_snap_focal_button"
            >
              🎯 Snap to {taxonShortName}
              {focalTaxon.isExtinct && focalSnapAgeMa > 0 ? ' Extinction' : ''} ({focalSnapAgeMa} Ma)
            </button>
          )}

          {focalTaxon.isExtinct && focalSnapAgeMa > 0.5 && scrubbedAgeMa > 0.25 && (
            <button
              type="button"
              className="paleomap-chip-btn"
              onClick={() => {
                setIsAnimating(false);
                onScrubAgeChange(0);
              }}
              data-testid="paleomap_jump_modern_button"
            >
              ⛏️ Found Location (0 Ma)
            </button>
          )}
        </div>
      </div>

      {/* Interactive Zoomable & Pannable 2D Natural Earth SVG Map */}
      <div className="paleomap-canvas-wrap" ref={canvasWrapRef}>
        <div className="paleomap-zoom-controls" role="group" aria-label="Map zoom and fullscreen controls">
          <button
            type="button"
            className="paleomap-zoom-btn"
            aria-label={isMapFullscreen ? 'Exit fullscreen map' : 'Expand map to fullscreen'}
            aria-pressed={isMapFullscreen}
            data-testid="paleomap_fullscreen_toggle"
            onClick={onToggleFullscreen}
          >
            {isMapFullscreen ? '⤡' : '⤢'}
          </button>
          <button
            type="button"
            className="paleomap-zoom-btn"
            aria-label="Zoom in map"
            onClick={() => handleZoomChange(zoom * 1.5)}
            disabled={zoom >= maxZoom}
          >
            +
          </button>
          <button
            type="button"
            className="paleomap-zoom-btn"
            aria-label="Zoom out map"
            onClick={() => handleZoomChange(zoom / 1.5)}
            disabled={zoom <= 1}
          >
            −
          </button>
          {zoom > 1 && (
            <button
              type="button"
              className="paleomap-zoom-btn paleomap-zoom-reset"
              aria-label="Reset map zoom"
              onClick={() => handleZoomChange(1)}
            >
              {zoom.toFixed(1)}×
            </button>
          )}
        </div>

        {showGplatesSyncPill && (
          <span className="paleomap-sync-pill" role="status" aria-live="polite">
            Syncing GPlates…
          </span>
        )}

        {!isMapFullscreen && (
          <span className="paleomap-canvas-hint" aria-hidden="true">
            Tap map for Fullscreen ⤢
          </span>
        )}

        <svg
          ref={svgRef}
          viewBox={viewBoxStr}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`Natural Earth paleogeographic world map at ${scrubbedAgeMa} Ma showing ${clusters.length} fossil locality markers`}
          className={`paleomap-svg-canvas${zoom > 1 ? ' is-zoomed' : ''}${isActivelyMoving ? ' is-scrubbing' : ''}`}
          style={{ touchAction: isMapFullscreen || zoom > 1 ? 'none' : 'pan-y' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <g dangerouslySetInnerHTML={eraSvgMarkup} />

          {/* Live GPlates MERDITH2021 Filled Land Polygons & Coastlines (smooth opacity cross-fade after scrubbing settles) */}
          {hasGplatesGeometry && (
            <g
              className={`gplates-overlay${hdVisible ? ' is-visible' : ''}`}
              clipPath="url(#atlasWorldClip)"
              aria-hidden={!hdVisible}
            >
              {gplatesLandPolygons.length > 0
                ? gplatesLandPolygons.map((poly, idx) => (
                    <path
                      key={`glp-${idx}`}
                      d={poly.d}
                      fill={getBiomeFillForLatitude(poly.absLat, scrubbedAgeMa, true)}
                      stroke="#7dd3fc"
                      strokeWidth={(0.48 * markerScale).toFixed(2)}
                      strokeOpacity="0.28"
                      fillOpacity="0.96"
                    />
                  ))
                : gplatesLandPaths.map((d, idx) => (
                    <path
                      key={`gl-${idx}`}
                      d={d}
                      fill={getBiomeFillForLatitude(30, scrubbedAgeMa, true)}
                      stroke="#7dd3fc"
                      strokeWidth={(0.48 * markerScale).toFixed(2)}
                      strokeOpacity="0.28"
                      fillOpacity="0.96"
                    />
                  ))}
              {gplatesSvgPaths.map((d, idx) => (
                <path
                  key={`gc-${idx}`}
                  d={d}
                  fill="none"
                  stroke="#7dd3fc"
                  strokeWidth={(0.8 * markerScale).toFixed(2)}
                  strokeOpacity="0.72"
                />
              ))}
            </g>
          )}

          {/* Contextual continent & ocean labels stay visible above both offline and HD layers */}
          <g
            className="atlas-labels-overlay"
            pointerEvents="none"
            dangerouslySetInnerHTML={eraLabelsMarkup}
          />

          {/* Continental Drift Trajectory Vector for Active Locality */}
          {driftArcPath && activeItem && (
            <g className="paleomap-drift-vector" pointerEvents="none">
              <path
                d={driftArcPath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={(1.3 * markerScale).toFixed(2)}
                strokeDasharray={`${(3.5 * markerScale).toFixed(1)} ${(2.5 * markerScale).toFixed(1)}`}
                opacity="0.88"
              />
              <circle
                cx={activeItem.projected.modernX.toFixed(1)}
                cy={activeItem.projected.modernY.toFixed(1)}
                r={(3.6 * markerScale).toFixed(1)}
                fill="none"
                stroke="#fbbf24"
                strokeWidth={(1.2 * markerScale).toFixed(2)}
                strokeDasharray={`${(2 * markerScale).toFixed(1)} ${(1.5 * markerScale).toFixed(1)}`}
              />
              <circle
                cx={activeItem.projected.paleoX.toFixed(1)}
                cy={activeItem.projected.paleoY.toFixed(1)}
                r={(2.2 * markerScale).toFixed(1)}
                fill="#f59e0b"
                opacity="0.85"
              />
            </g>
          )}

          {/* Clustered Locality Pins with smooth alignment glide on HD cross-fade */}
          {clusters.map((cluster) => {
            const loc = cluster.primary.locality;
            const pinState = cluster.primary.pinState;
            const isSelected = activeCluster?.id === cluster.id;
            const isFocalLiving = pinState === 'focal-living';
            const isTrackedOrDig = pinState === 'tracked-fossil' || pinState === 'modern-dig-site';
            const isFocal = cluster.hasFocal;
            const radius = (isFocal ? 5.6 : isSelected ? 5.0 : cluster.count > 1 ? 4.8 : 3.9) * markerScale;
            const fillColor = isFocalLiving
              ? '#fb7185'
              : isTrackedOrDig
                ? '#f59e0b'
                : '#38bdf8';
            const strokeColor = isSelected ? '#ffffff' : isFocalLiving ? '#ffe4e6' : '#0f172a';
            const labelText =
              cluster.count > 1
                ? `${loc.taxonName} (+${cluster.count - 1})`
                : `${loc.taxonName} (${loc.ageMa} Ma)`;
            const fontSize = (isFocal || isSelected ? 7.8 : 6.7) * markerScale;
            const labelOffset = radius + 3.8 * markerScale;

            return (
              <g
                key={cluster.id}
                role="button"
                tabIndex={0}
                className="paleomap-pin-cluster"
                style={{
                  cursor: 'pointer',
                  transform: `translate(${cluster.x.toFixed(1)}px, ${cluster.y.toFixed(1)}px)`,
                }}
                data-pin-interactive="true"
                data-pin-state={pinState}
                onClick={() => {
                  recordDiagnosticBreadcrumb('paleomap_select_pin', {
                    taxon: loc.taxonName,
                    ageMa: loc.ageMa,
                    count: cluster.count,
                    pinState,
                  });
                  setSelectedOccurrenceId(loc.occurrenceId);
                  setFullscreenInspectorOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedOccurrenceId(loc.occurrenceId);
                    setFullscreenInspectorOpen(true);
                  }
                }}
              >
                <title>
                  {`${loc.taxonName} (${loc.ageMa} Ma)${loc.formation ? ` — ${loc.formation}` : ''} • ${getPinStateTag(pinState).label} • At ${scrubbedAgeMa} Ma: ${formatCoord(cluster.primary.projected.lat, cluster.primary.projected.lng)} • Drift to found site: ${cluster.primary.projected.driftKm.toLocaleString()} km`}
                </title>
                {(isFocal || isSelected) && (
                  <circle
                    cx={0}
                    cy={0}
                    r={(radius + 3.6 * markerScale).toFixed(1)}
                    fill="none"
                    stroke={isSelected ? '#38bdf8' : '#fb7185'}
                    strokeWidth={(1.2 * markerScale).toFixed(2)}
                    strokeDasharray={isTrackedOrDig ? `${(2.6 * markerScale).toFixed(1)} ${(1.8 * markerScale).toFixed(1)}` : undefined}
                    opacity="0.82"
                  />
                )}
                <circle
                  cx={0}
                  cy={0}
                  r={radius.toFixed(1)}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={(1.3 * markerScale).toFixed(2)}
                />
                {isTrackedOrDig && cluster.count === 1 && (
                  <circle
                    cx={0}
                    cy={0}
                    r={(radius * 0.42).toFixed(1)}
                    fill="#0f172a"
                    pointerEvents="none"
                  />
                )}
                {cluster.count > 1 && (
                  <text
                    x={0}
                    y={(2.4 * markerScale).toFixed(1)}
                    fill="#0f172a"
                    fontSize={(5.8 * markerScale).toFixed(1)}
                    fontWeight="800"
                    textAnchor="middle"
                    pointerEvents="none"
                  >
                    {cluster.count}
                  </text>
                )}
                {(cluster.labelSide !== 'none' || isSelected) && (
                  <text
                    x={(cluster.labelSide === 'left' ? -labelOffset : labelOffset).toFixed(1)}
                    y={(2.5 * markerScale).toFixed(1)}
                    textAnchor={cluster.labelSide === 'left' ? 'end' : 'start'}
                    fill={isFocal || isSelected ? '#ffffff' : '#bae6fd'}
                    fontSize={fontSize.toFixed(1)}
                    fontWeight={isFocal || isSelected ? '700' : '600'}
                    stroke="#020617"
                    strokeWidth={(2.2 * markerScale).toFixed(1)}
                    paintOrder="stroke fill"
                    pointerEvents="none"
                  >
                    {labelText}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Honest Empty-Horizon / Pre-Origin Banner */}
      {selectedItems.length === 0 && (
        <div
          className="paleomap-empty-banner"
          role="status"
          aria-live="polite"
          data-testid="paleomap_empty_horizon_status"
        >
          <span>
            {isLoadingPbdb && scrubbedAgeMa >= 0.02 && scrubbedAgeMa <= 580
              ? `⏳ Loading PBDB fossils for ${scrubbedAgeMa} Ma…`
              : scrubbedAgeMa > 3800
                ? `🌋 Hadean–Eoarchean pre-fossil horizon (${scrubbedAgeMa} Ma) — predates preserved fossil localities.`
                : isPreOrigin
                  ? `⏳ ${getTaxonDisplayName(focalTaxon)} had not evolved yet at ${scrubbedAgeMa} Ma (lived ${earlyMa}–${lateMa} Ma).`
                  : `No cataloged fossil sites for ${getTaxonDisplayName(focalTaxon)} at ${scrubbedAgeMa} Ma — refresh PBDB or enable Contemporaries.`}
          </span>
          {(isPreOrigin || (!effectiveShowContemporaries && availableContemporariesCount > 0)) && (
            <div className="paleomap-empty-actions">
              {isPreOrigin && (
                <button
                  type="button"
                  className="paleomap-chip-btn"
                  onClick={() => {
                    setIsAnimating(false);
                    onScrubAgeChange(focalSnapAgeMa);
                  }}
                >
                  🎯 Snap to {taxonShortName}
                  {focalTaxon.isExtinct && focalSnapAgeMa > 0 ? ' Extinction' : ''} ({focalSnapAgeMa} Ma)
                </button>
              )}
              {!effectiveShowContemporaries && availableContemporariesCount > 0 && (
                <button
                  type="button"
                  className="paleomap-chip-btn"
                  onClick={handleToggleContemporaries}
                >
                  Show Contemporaries ({availableContemporariesCount})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Selected Locality Inspector Card */}
      {activeItem && (!isMapFullscreen || fullscreenInspectorOpen) && (
        <section
          className="paleomap-inspector-card"
          aria-label="Selected fossil locality details"
          data-testid="paleomap_locality_inspector"
        >
          <div className="paleomap-inspector-body">
            <div className="paleomap-inspector-title-row">
              <strong className="paleomap-inspector-title">
                📍 {activeItem.locality.taxonName} ({activeItem.locality.ageMa} Ma)
              </strong>
              <span
                className={`paleomap-inspector-tag ${getPinStateTag(activeItem.pinState).className}`.trim()}
              >
                {getPinStateTag(activeItem.pinState).label}
              </span>
              {isMapFullscreen && (
                <button
                  type="button"
                  className="paleomap-inspector-dismiss-btn"
                  aria-label="Hide locality card"
                  onClick={() => setFullscreenInspectorOpen(false)}
                >
                  ✕
                </button>
              )}
            </div>
            {activeItem.locality.formation && (
              <div className="paleomap-inspector-sub">
                {activeItem.locality.formation}
                {activeItem.locality.paleoContinent
                  ? ` • ${activeItem.locality.paleoContinent}`
                  : ''}
              </div>
            )}
            <div className="paleomap-inspector-coords">
              <span>
                At {scrubbedAgeMa} Ma: {formatCoord(activeItem.projected.lat, activeItem.projected.lng)}
              </span>
              <span aria-hidden="true">→</span>
              <span>
                Found: {formatCoord(activeItem.locality.modernLat, activeItem.locality.modernLng)}
              </span>
              {activeItem.projected.driftKm >= 50 && (
                <span className="paleomap-drift-km">
                  ({activeItem.projected.driftKm.toLocaleString()} km drift)
                </span>
              )}
            </div>
            {activeCluster && activeCluster.count > 1 && (
              <div className="paleomap-cluster-members">
                {activeCluster.members.slice(0, 6).map((m) => (
                  <button
                    key={m.locality.occurrenceId}
                    type="button"
                    className={`paleomap-chip-btn${
                      m.locality.occurrenceId === activeItem.locality.occurrenceId
                        ? ' is-active'
                        : ''
                    }`}
                    onClick={() => setSelectedOccurrenceId(m.locality.occurrenceId)}
                  >
                    {m.locality.taxonName} ({m.locality.ageMa} Ma)
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="paleomap-explore-btn"
            onClick={() => onSelectLocality(activeItem.locality)}
            data-testid="paleomap_explore_locality_button"
          >
            Explore Taxon →
          </button>
        </section>
      )}

      {/* Layer & Contemporaries Toolbar */}
      <div className="paleomap-toolbar">
        <div className="paleomap-toolbar-group" role="group" aria-label="Fossil pin filters">
          <button
            type="button"
            className={`paleomap-chip-btn${effectiveShowContemporaries ? ' is-active' : ''}`}
            onClick={handleToggleContemporaries}
            aria-pressed={effectiveShowContemporaries}
            data-testid="paleomap_toggle_contemporaries"
          >
            Contemporaries{effectiveShowContemporaries ? ` (${contemporaryCount})` : ''}
          </button>
        </div>

        <div className="paleomap-toolbar-group" role="group" aria-label="Map layers">
          <button
            type="button"
            className={`paleomap-chip-btn${showDriftVectors ? ' is-active' : ''}`}
            onClick={() => setShowDriftVectors((prev) => !prev)}
            aria-pressed={showDriftVectors}
          >
            Drift Vectors
          </button>
          <button
            type="button"
            className={`paleomap-chip-btn${useGplatesLayer ? ' is-active' : ''}`}
            onClick={() => setUseGplatesLayer((prev) => !prev)}
            aria-pressed={useGplatesLayer}
            data-testid="paleomap_toggle_hd"
          >
            HD Coastlines ({hdVisible ? `${gplatesAgeMa} Ma` : 'GPlates'})
          </button>
        </div>
      </div>

      {/* Action Buttons: Live PBDB + GPlates */}
      <div className="paleomap-actions-row">
        <button
          type="button"
          onClick={onFetchPbdbLocalities}
          disabled={isLoadingPbdb}
          data-testid="paleomap_fetch_pbdb_button"
          className="paleomap-action-btn"
        >
          {isLoadingPbdb
            ? 'Loading PBDB Fossils…'
            : `🔄 Refresh PBDB Fossils for ${taxonShortName}`}
        </button>

        <button
          type="button"
          onClick={() => {
            setUseGplatesLayer(true);
            onFetchGplatesCoastlines();
          }}
          disabled={isLoadingGplates || scrubbedAgeMa > 750}
          data-testid="paleomap_fetch_gplates_button"
          className="paleomap-action-btn"
        >
          {scrubbedAgeMa > 750
            ? 'GPlates covers 0–750 Ma'
            : isLoadingGplates
              ? 'Loading GPlates Coastlines…'
              : `🌍 Sync Live ${Math.min(750, Math.round(scrubbedAgeMa))} Ma GPlates`}
        </button>
      </div>

      {/* Map Legend & Configuration Summary */}
      <div className="paleomap-legend-row">
        <span>
          <strong>Configuration:</strong> {eraData.configurationName}
          {hdVisible ? ` • GPlates MERDITH2021 (${gplatesAgeMa} Ma)` : ''}
        </span>
        <div className="paleomap-legend-items">
          <span>🔴 Living / Extinction</span>
          <span>🟠 Tracked / Found Site</span>
          {effectiveShowContemporaries && <span>🔵 Contemporary ({contemporaryCount})</span>}
        </div>
      </div>

      {/* Dynamic Quick-Jump Locality Pills (updates with slider!) */}
      {selectedItems.length > 0 && (
        <div className="paleomap-pill-strip" aria-label="Locations at current horizon">
          {selectedItems.slice(0, 14).map((item) => {
            const loc = item.locality;
            const isSelected = activeItem?.locality.occurrenceId === loc.occurrenceId;
            return (
              <button
                key={loc.occurrenceId}
                type="button"
                onClick={() => {
                  recordDiagnosticBreadcrumb('paleomap_select_pill', {
                    taxon: loc.taxonName,
                    ageMa: loc.ageMa,
                    pinState: item.pinState,
                  });
                  setSelectedOccurrenceId(loc.occurrenceId);
                  setFullscreenInspectorOpen(true);
                }}
                onDoubleClick={() => onSelectLocality(loc)}
                className={`paleomap-locality-pill${isSelected ? ' is-selected' : ''}`}
              >
                📍 {loc.taxonName} ({loc.ageMa} Ma)
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PaleoMapSheet({
  focalTaxon,
  scrubbedAgeMa,
  periodFilter,
  liveLocalities,
  descendantTaxonIds,
  showContemporaries,
  gplatesLandPolygons = [],
  gplatesLandPaths = [],
  gplatesSvgPaths,
  gplatesReconstructedPoints,
  gplatesAgeMa,
  macrostratInterval = null,
  isLoadingPbdb = false,
  isLoadingGplates = false,
  isInlinePanel = false,
  onScrubAgeChange,
  onPeriodFilterChange,
  onToggleContemporaries,
  onScrubInteractionChange,
  onFetchPbdbLocalities,
  onFetchGplatesCoastlines,
  onSelectLocality,
  onDismiss,
}: PaleoMapSheetProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);

  // Intercept Escape in capture phase so fullscreen exits before the sheet or global Escape handler runs
  useEffect(() => {
    if (!isMapFullscreen || typeof window === 'undefined') return;
    const handleCaptureKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setIsMapFullscreen(false);
    };
    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleCaptureKeyDown, true);
    };
  }, [isMapFullscreen]);

  const isMapFullscreenRef = useRef(isMapFullscreen);
  isMapFullscreenRef.current = isMapFullscreen;

  useEffect(() => {
    if (isInlinePanel) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (typeof dialog.showModal === 'function' && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore in SSR/unsupported DOM
      }
    }

    let pressedOutside = false;
    const isOutside = (e: PointerEvent): boolean => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent): void => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent): void => {
      if (!isMapFullscreenRef.current && pressedOutside && isOutside(e) && onDismiss) {
        onDismiss();
      }
      pressedOutside = false;
    };

    if (
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
      if (dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      }
    };
  }, [isInlinePanel, onDismiss]);

  const enterFullscreen = useCallback(() => setIsMapFullscreen(true), []);
  const exitFullscreen = useCallback(() => setIsMapFullscreen(false), []);
  const toggleFullscreen = useCallback(() => setIsMapFullscreen((prev) => !prev), []);

  if (isInlinePanel) {
    return (
      <aside
        className={`paleomap-inline-panel${isMapFullscreen ? ' is-map-fullscreen' : ''}`}
        aria-labelledby={headingId}
        data-testid="paleomap_inline_panel"
      >
        <PaleoMapInnerContent
          headingId={headingId}
          focalTaxon={focalTaxon}
          scrubbedAgeMa={scrubbedAgeMa}
          periodFilter={periodFilter}
          liveLocalities={liveLocalities}
          descendantTaxonIds={descendantTaxonIds}
          showContemporariesProp={showContemporaries}
          gplatesLandPolygons={gplatesLandPolygons}
          gplatesLandPaths={gplatesLandPaths}
          gplatesSvgPaths={gplatesSvgPaths}
          gplatesReconstructedPoints={gplatesReconstructedPoints}
          gplatesAgeMa={gplatesAgeMa}
          macrostratInterval={macrostratInterval}
          isLoadingPbdb={isLoadingPbdb}
          isLoadingGplates={isLoadingGplates}
          isInlinePanel={true}
          isMapFullscreen={isMapFullscreen}
          onEnterFullscreen={enterFullscreen}
          onExitFullscreen={exitFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onScrubAgeChange={onScrubAgeChange}
          onPeriodFilterChange={onPeriodFilterChange}
          onToggleContemporaries={onToggleContemporaries}
          onScrubInteractionChange={onScrubInteractionChange}
          onFetchPbdbLocalities={onFetchPbdbLocalities}
          onFetchGplatesCoastlines={onFetchGplatesCoastlines}
          onSelectLocality={onSelectLocality}
          onDismiss={onDismiss}
        />
      </aside>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      className={`pwa-dialog-sheet paleomap-dialog-sheet${isMapFullscreen ? ' is-map-fullscreen' : ''}`}
      aria-labelledby={headingId}
      data-testid="paleomap_sheet"
      onCancel={(e) => {
        e.preventDefault();
        if (isMapFullscreen) {
          setIsMapFullscreen(false);
          return;
        }
        if (onDismiss) {
          onDismiss();
        }
      }}
      {...({ closedby: isMapFullscreen ? 'closerequest' : 'any' } as Record<string, string>)}
    >
      <PaleoMapInnerContent
        headingId={headingId}
        focalTaxon={focalTaxon}
        scrubbedAgeMa={scrubbedAgeMa}
        periodFilter={periodFilter}
        liveLocalities={liveLocalities}
        descendantTaxonIds={descendantTaxonIds}
        showContemporariesProp={showContemporaries}
        gplatesLandPolygons={gplatesLandPolygons}
        gplatesLandPaths={gplatesLandPaths}
        gplatesSvgPaths={gplatesSvgPaths}
        gplatesReconstructedPoints={gplatesReconstructedPoints}
        gplatesAgeMa={gplatesAgeMa}
        macrostratInterval={macrostratInterval}
        isLoadingPbdb={isLoadingPbdb}
        isLoadingGplates={isLoadingGplates}
        isInlinePanel={false}
        isMapFullscreen={isMapFullscreen}
        onEnterFullscreen={enterFullscreen}
        onExitFullscreen={exitFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onScrubAgeChange={onScrubAgeChange}
        onPeriodFilterChange={onPeriodFilterChange}
        onToggleContemporaries={onToggleContemporaries}
        onScrubInteractionChange={onScrubInteractionChange}
        onFetchPbdbLocalities={onFetchPbdbLocalities}
        onFetchGplatesCoastlines={onFetchGplatesCoastlines}
        onSelectLocality={onSelectLocality}
        onDismiss={onDismiss}
      />
    </dialog>
  );
}
