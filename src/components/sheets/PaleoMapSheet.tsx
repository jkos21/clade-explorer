import {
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
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';
import {
  getTaxonRepresentativeAgeMa,
  toCladeTemporalShape,
} from '../../domain/urlState.ts';
import { recordDiagnosticBreadcrumb } from '../../services/crashDiagnostics.ts';
import type { MacrostratIntervalSummary } from '../../services/scientificApiClient.ts';
import type {
  GeologicalPeriodFilter,
  PaleoLocality,
} from '../../types/lineage.ts';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  buildDriftArcSvgPath,
  clusterProjectedLocalities,
  filterLocalitiesForHorizon,
  getPaleogeographyEraData,
  type LocalityFilterMode,
} from '../../views/paleoOutlines.ts';

export interface PaleoMapSheetProps {
  focalTaxon: TaxonNode;
  scrubbedAgeMa: number;
  periodFilter: GeologicalPeriodFilter;
  liveLocalities: readonly PaleoLocality[];
  gplatesLandPaths?: readonly string[];
  gplatesSvgPaths: readonly string[];
  gplatesAgeMa: number | null;
  macrostratInterval?: MacrostratIntervalSummary | null;
  isLoadingPbdb?: boolean;
  isLoadingGplates?: boolean;
  isInlinePanel?: boolean;
  onScrubAgeChange: (ageMa: number) => void;
  onPeriodFilterChange: (period: GeologicalPeriodFilter) => void;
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
  gplatesLandPaths: readonly string[];
  gplatesSvgPaths: readonly string[];
  gplatesAgeMa: number | null;
  macrostratInterval: MacrostratIntervalSummary | null;
  isLoadingPbdb: boolean;
  isLoadingGplates: boolean;
  isInlinePanel: boolean;
  onScrubAgeChange: (ageMa: number) => void;
  onPeriodFilterChange: (period: GeologicalPeriodFilter) => void;
  onFetchPbdbLocalities: () => void;
  onFetchGplatesCoastlines: () => void;
  onSelectLocality: (locality: PaleoLocality) => void;
  onDismiss?: () => void;
}

function formatCoord(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lng).toFixed(1)}°${ew}`;
}

function clampPan(
  centerX: number,
  centerY: number,
  zoom: number,
): { cx: number; cy: number } {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeCx = Number.isFinite(centerX) ? centerX : MAP_WIDTH / 2;
  const safeCy = Number.isFinite(centerY) ? centerY : MAP_HEIGHT / 2;
  const halfW = MAP_WIDTH / (2 * safeZoom);
  const halfH = MAP_HEIGHT / (2 * safeZoom);
  return {
    cx: Math.max(halfW, Math.min(MAP_WIDTH - halfW, safeCx)),
    cy: Math.max(halfH, Math.min(MAP_HEIGHT - halfH, safeCy)),
  };
}

function PaleoMapInnerContent({
  headingId,
  focalTaxon,
  scrubbedAgeMa,
  periodFilter,
  liveLocalities,
  gplatesLandPaths,
  gplatesSvgPaths,
  gplatesAgeMa,
  macrostratInterval,
  isLoadingPbdb,
  isLoadingGplates,
  isInlinePanel,
  onScrubAgeChange,
  onPeriodFilterChange,
  onFetchPbdbLocalities,
  onFetchGplatesCoastlines,
  onSelectLocality,
  onDismiss,
}: PaleoMapInnerProps): ReactElement {
  const sliderId = useId();
  const periodSelectId = useId();

  const [localityMode, setLocalityMode] = useState<LocalityFilterMode>('horizon');
  const [showDriftVectors, setShowDriftVectors] = useState(true);
  const [useGplatesLayer, setUseGplatesLayer] = useState(true);
  const [isAnimating, setIsAnimating] = useState(false);
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [viewCenter, setViewCenter] = useState<{ cx: number; cy: number }>({
    cx: MAP_WIDTH / 2,
    cy: MAP_HEIGHT / 2,
  });

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startCx: number;
    startCy: number;
  } | null>(null);
  const ageRef = useRef(scrubbedAgeMa);
  ageRef.current = scrubbedAgeMa;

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

  const gplatesIsFresh =
    useGplatesLayer &&
    gplatesAgeMa !== null &&
    scrubbedAgeMa <= 750 &&
    Math.abs(gplatesAgeMa - scrubbedAgeMa) <= 3 &&
    (gplatesLandPaths.length > 0 || gplatesSvgPaths.length > 0);

  const eraData = useMemo(
    () =>
      getPaleogeographyEraData(scrubbedAgeMa, {
        hideOfflineLandmasses: gplatesIsFresh && gplatesLandPaths.length > 0,
        showBiomes: true,
        showGraticule: true,
      }),
    [scrubbedAgeMa, gplatesIsFresh, gplatesLandPaths.length],
  );
  const eraSvgMarkup = useMemo(
    () => ({ __html: eraData.svgContent }),
    [eraData.svgContent],
  );

  const cladeShape = useMemo(() => toCladeTemporalShape(focalTaxon), [focalTaxon]);
  const temporalStatus = getTaxonTemporalStatus(cladeShape, {
    periodFilter,
    scrubbedAgeMa,
  });
  const focalRepAgeMa = useMemo(
    () => getTaxonRepresentativeAgeMa(focalTaxon),
    [focalTaxon],
  );
  const sliderValue = ageMaToSlider(scrubbedAgeMa);

  const sliderStyle = {
    '--attr-min': '0',
    '--attr-max': '1000',
    '--control-value': String(sliderValue),
  } as CSSProperties;

  const horizonItems = useMemo(
    () =>
      filterLocalitiesForHorizon(liveLocalities, {
        scrubbedAgeMa,
        periodFilter,
        focalTaxon,
        mode: 'horizon',
      }),
    [liveLocalities, scrubbedAgeMa, periodFilter, focalTaxon],
  );

  const focalItems = useMemo(
    () =>
      filterLocalitiesForHorizon(liveLocalities, {
        scrubbedAgeMa,
        periodFilter,
        focalTaxon,
        mode: 'focal',
      }),
    [liveLocalities, scrubbedAgeMa, periodFilter, focalTaxon],
  );

  const allItems = useMemo(
    () =>
      filterLocalitiesForHorizon(liveLocalities, {
        scrubbedAgeMa,
        periodFilter,
        focalTaxon,
        mode: 'all',
      }),
    [liveLocalities, scrubbedAgeMa, periodFilter, focalTaxon],
  );

  const filteredItems =
    localityMode === 'horizon'
      ? horizonItems
      : localityMode === 'focal'
        ? focalItems
        : allItems;

  const clusters = useMemo(
    () =>
      clusterProjectedLocalities(
        filteredItems,
        zoom >= 2.5 ? 8 : zoom >= 1.5 ? 12 : 16,
        zoom >= 2 ? 14 : 8,
      ),
    [filteredItems, zoom],
  );

  const activeItem = useMemo(() => {
    if (selectedOccurrenceId) {
      const found =
        filteredItems.find((i) => i.locality.occurrenceId === selectedOccurrenceId) ??
        allItems.find((i) => i.locality.occurrenceId === selectedOccurrenceId);
      if (found) return found;
    }
    return filteredItems[0] ?? null;
  }, [selectedOccurrenceId, filteredItems, allItems]);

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

  const focalStartSlider = ageMaToSlider(cladeShape.stratigraphy.earlyAgeMa);
  const focalEndSlider = ageMaToSlider(cladeShape.stratigraphy.lateAgeMa);
  const focalBandLeftPct = (Math.min(focalStartSlider, focalEndSlider) / 1000) * 100;
  const focalBandWidthPct = Math.max(
    1.2,
    (Math.abs(focalEndSlider - focalStartSlider) / 1000) * 100,
  );

  const viewW = MAP_WIDTH / zoom;
  const viewH = MAP_HEIGHT / zoom;
  const clampedCenter = clampPan(viewCenter.cx, viewCenter.cy, zoom);
  const viewX = clampedCenter.cx - viewW / 2;
  const viewY = clampedCenter.cy - viewH / 2;
  const viewBoxStr = `${viewX.toFixed(1)} ${viewY.toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}`;
  const markerScale = 1 / Math.sqrt(zoom);

  const activeIcsColor = macrostratInterval?.color ?? eraData.icsColorHex;
  const activeStageText = macrostratInterval?.name ?? eraData.icsStageLabel;
  const taxonShortName = focalTaxon.scientificName.split('(')[0]?.trim().split(' ')[0] ?? focalTaxon.scientificName;

  const handleZoomChange = (nextZoomRaw: number): void => {
    const safeRaw = Number.isFinite(nextZoomRaw) ? nextZoomRaw : 1;
    const nextZoom = Math.max(1, Math.min(4, Number(safeRaw.toFixed(2))));
    recordDiagnosticBreadcrumb('paleomap_zoom', {
      from: zoom,
      to: nextZoom,
      ageMa: scrubbedAgeMa,
      gplatesFresh: gplatesIsFresh,
      clusters: clusters.length,
    });
    setZoom(nextZoom);
    setViewCenter((prev) =>
      nextZoom === 1
        ? { cx: MAP_WIDTH / 2, cy: MAP_HEIGHT / 2 }
        : clampPan(prev.cx, prev.cy, nextZoom),
    );
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (zoom <= 1) return;
    if ((e.target as Element | null)?.closest?.('[data-pin-interactive="true"]')) {
      return;
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCx: clampedCenter.cx,
      startCy: clampedCenter.cy,
    };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore Android Chrome multi-touch pointer capture races
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) {
      return;
    }
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    const dxUnits = ((e.clientX - drag.startX) / rect.width) * viewW;
    const dyUnits = ((e.clientY - drag.startY) / rect.height) * viewH;
    setViewCenter(clampPan(drag.startCx - dxUnits, drag.startCy - dyUnits, zoom));
  };

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore already-released pointer IDs on Android Chrome
      }
      dragRef.current = null;
    }
  };

  return (
    <div
      className={`paleomap-surface${isInlinePanel ? ' is-inline' : ''}`}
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
              <strong>{getTaxonDisplayName(focalTaxon)}</strong> (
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

        {onDismiss && !isInlinePanel && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close Paleogeography Map"
            data-testid="close_paleomap_button"
            className="paleomap-close-btn"
          >
            ✕
          </button>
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
            onChange={(e) => {
              setIsAnimating(false);
              const nextAge = sliderToAgeMa(Number(e.target.value));
              onScrubAgeChange(nextAge);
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

        <div className="paleomap-playback-row">
          <button
            type="button"
            className={`paleomap-chip-btn${isAnimating ? ' is-active' : ''}`}
            onClick={() => {
              if (!isAnimating && scrubbedAgeMa <= 0.1) {
                onScrubAgeChange(541);
              }
              setIsAnimating((prev) => !prev);
            }}
            data-testid="paleomap_animate_button"
          >
            {isAnimating ? '⏸ Pause Drift' : '▶ Animate Drift'}
          </button>

          {Math.abs(scrubbedAgeMa - focalRepAgeMa) > 1 && (
            <button
              type="button"
              className="paleomap-chip-btn"
              onClick={() => {
                setIsAnimating(false);
                onScrubAgeChange(focalRepAgeMa);
              }}
              data-testid="paleomap_snap_focal_button"
            >
              🎯 Snap to {taxonShortName} ({focalRepAgeMa} Ma)
            </button>
          )}
        </div>
      </div>

      {/* Interactive Zoomable & Pannable 2D Natural Earth SVG Map */}
      <div className="paleomap-canvas-wrap">
        <div className="paleomap-zoom-controls" role="group" aria-label="Map zoom controls">
          <button
            type="button"
            className="paleomap-zoom-btn"
            aria-label="Zoom in map"
            onClick={() => handleZoomChange(zoom * 1.5)}
            disabled={zoom >= 4}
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

        <svg
          viewBox={viewBoxStr}
          role="img"
          aria-label={`Natural Earth paleogeographic world map at ${scrubbedAgeMa} Ma showing ${clusters.length} fossil locality markers`}
          className={`paleomap-svg-canvas${zoom > 1 ? ' is-zoomed' : ''}`}
          style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <g dangerouslySetInnerHTML={eraSvgMarkup} />

          {/* Live GPlates MERDITH2021 Filled Land Polygons & Coastlines (only when fresh for scrubbedAgeMa) */}
          {gplatesIsFresh && (
            <g className="gplates-overlay" clipPath="url(#atlasWorldClip)">
              {gplatesLandPaths.map((d, idx) => (
                <path
                  key={`gl-${idx}`}
                  d={d}
                  fill="#264253"
                  stroke="#38bdf8"
                  strokeWidth={(0.65 * markerScale).toFixed(2)}
                  strokeOpacity="0.72"
                  fillOpacity="0.92"
                />
              ))}
              {gplatesSvgPaths.map((d, idx) => (
                <path
                  key={`gc-${idx}`}
                  d={d}
                  fill="none"
                  stroke="#7dd3fc"
                  strokeWidth={(0.85 * markerScale).toFixed(2)}
                  strokeOpacity="0.88"
                />
              ))}
            </g>
          )}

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

          {/* Clustered Locality Pins with Collision-Free Labels */}
          {clusters.map((cluster) => {
            const loc = cluster.primary.locality;
            const isSelected = activeCluster?.id === cluster.id;
            const isFocal = cluster.hasFocal;
            const isRelict = cluster.primary.temporalStatus === 'relict-fossil';
            const radius = (isFocal ? 5.8 : isSelected ? 5.4 : cluster.count > 1 ? 5.2 : 4.2) * markerScale;
            const fillColor = isFocal
              ? '#fb7185'
              : isRelict
                ? '#64748b'
                : '#fbbf24';
            const strokeColor = isSelected ? '#ffffff' : isFocal ? '#ffe4e6' : '#0f172a';
            const labelText =
              cluster.count > 1
                ? `${loc.taxonName} (+${cluster.count - 1})`
                : `${loc.taxonName} (${loc.ageMa} Ma)`;
            const fontSize = (isFocal || isSelected ? 7.8 : 6.9) * markerScale;
            const labelOffset = radius + 3.5 * markerScale;

            return (
              <g
                key={cluster.id}
                role="button"
                tabIndex={0}
                data-pin-interactive="true"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  recordDiagnosticBreadcrumb('paleomap_select_pin', {
                    taxon: loc.taxonName,
                    ageMa: loc.ageMa,
                    count: cluster.count,
                  });
                  setSelectedOccurrenceId(loc.occurrenceId);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedOccurrenceId(loc.occurrenceId);
                  }
                }}
              >
                <title>
                  {`${loc.taxonName} (${loc.ageMa} Ma)${loc.formation ? ` — ${loc.formation}` : ''} • At ${scrubbedAgeMa} Ma: ${formatCoord(cluster.primary.projected.lat, cluster.primary.projected.lng)} • Drift: ${cluster.primary.projected.driftKm.toLocaleString()} km`}
                </title>
                {(isFocal || isSelected) && (
                  <circle
                    cx={cluster.x.toFixed(1)}
                    cy={cluster.y.toFixed(1)}
                    r={(radius + 3.6 * markerScale).toFixed(1)}
                    fill="none"
                    stroke={isSelected ? '#38bdf8' : '#fb7185'}
                    strokeWidth={(1.2 * markerScale).toFixed(2)}
                    opacity="0.72"
                  />
                )}
                <circle
                  cx={cluster.x.toFixed(1)}
                  cy={cluster.y.toFixed(1)}
                  r={radius.toFixed(1)}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={(1.3 * markerScale).toFixed(2)}
                />
                {cluster.count > 1 && (
                  <text
                    x={cluster.x.toFixed(1)}
                    y={(cluster.y + 2.4 * markerScale).toFixed(1)}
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
                    x={(
                      cluster.labelSide === 'left'
                        ? cluster.x - labelOffset
                        : cluster.x + labelOffset
                    ).toFixed(1)}
                    y={(cluster.y + 2.5 * markerScale).toFixed(1)}
                    textAnchor={cluster.labelSide === 'left' ? 'end' : 'start'}
                    fill={isFocal || isSelected ? '#ffffff' : '#e2e8f0'}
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

      {/* Selected Locality Inspector Card */}
      {activeItem && (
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
                className={`paleomap-inspector-tag${
                  activeItem.isFocalMatch
                    ? ' is-focal'
                    : activeItem.temporalStatus === 'relict-fossil'
                      ? ' is-relict'
                      : ''
                }`}
              >
                {activeItem.isFocalMatch
                  ? 'Focal Lineage'
                  : activeItem.temporalStatus === 'relict-fossil'
                    ? 'Older Fossil'
                    : 'Horizon Site'}
              </span>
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
                Paleo: {formatCoord(activeItem.locality.paleoLat, activeItem.locality.paleoLng)}
              </span>
              <span aria-hidden="true">→</span>
              <span>
                Modern: {formatCoord(activeItem.locality.modernLat, activeItem.locality.modernLng)}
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

      {/* Locality Lens & Layer Toolbar */}
      <div className="paleomap-toolbar">
        <div className="paleomap-toolbar-group" role="group" aria-label="Locality filter">
          <button
            type="button"
            className={`paleomap-chip-btn${localityMode === 'horizon' ? ' is-active' : ''}`}
            onClick={() => {
              recordDiagnosticBreadcrumb('paleomap_mode', { mode: 'horizon', ageMa: scrubbedAgeMa });
              setLocalityMode('horizon');
            }}
            data-testid="paleomap_mode_horizon"
          >
            Active Horizon ({horizonItems.length})
          </button>
          <button
            type="button"
            className={`paleomap-chip-btn${localityMode === 'focal' ? ' is-active' : ''}`}
            onClick={() => {
              recordDiagnosticBreadcrumb('paleomap_mode', { mode: 'focal', ageMa: scrubbedAgeMa });
              setLocalityMode('focal');
            }}
            data-testid="paleomap_mode_focal"
          >
            Focal Lineage ({focalItems.length})
          </button>
          <button
            type="button"
            className={`paleomap-chip-btn${localityMode === 'all' ? ' is-active' : ''}`}
            onClick={() => {
              recordDiagnosticBreadcrumb('paleomap_mode', { mode: 'all', ageMa: scrubbedAgeMa });
              setLocalityMode('all');
            }}
            data-testid="paleomap_mode_all"
          >
            All Eras ({allItems.length})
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
          >
            GPlates {gplatesIsFresh ? `${gplatesAgeMa} Ma` : 'MERDITH2021'}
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
          {gplatesIsFresh ? ` • GPlates MERDITH2021 (${gplatesAgeMa} Ma)` : ''}
        </span>
        <div className="paleomap-legend-items">
          <span>🔴 Focal</span>
          <span>🟡 Active ({horizonItems.length})</span>
          <span>⚪ Older Relic</span>
          <span>🔵 GPlates</span>
        </div>
      </div>

      {/* Dynamic Quick-Jump Locality Pills (updates with slider!) */}
      {filteredItems.length > 0 && (
        <div className="paleomap-pill-strip" aria-label="Locations at current horizon">
          {filteredItems.slice(0, 14).map((item) => {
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
                  });
                  setSelectedOccurrenceId(loc.occurrenceId);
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
  gplatesLandPaths = [],
  gplatesSvgPaths,
  gplatesAgeMa,
  macrostratInterval = null,
  isLoadingPbdb = false,
  isLoadingGplates = false,
  isInlinePanel = false,
  onScrubAgeChange,
  onPeriodFilterChange,
  onFetchPbdbLocalities,
  onFetchGplatesCoastlines,
  onSelectLocality,
  onDismiss,
}: PaleoMapSheetProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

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
      if (pressedOutside && isOutside(e) && onDismiss) {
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

  if (isInlinePanel) {
    return (
      <aside
        className="paleomap-inline-panel"
        aria-labelledby={headingId}
        data-testid="paleomap_inline_panel"
      >
        <PaleoMapInnerContent
          headingId={headingId}
          focalTaxon={focalTaxon}
          scrubbedAgeMa={scrubbedAgeMa}
          periodFilter={periodFilter}
          liveLocalities={liveLocalities}
          gplatesLandPaths={gplatesLandPaths}
          gplatesSvgPaths={gplatesSvgPaths}
          gplatesAgeMa={gplatesAgeMa}
          macrostratInterval={macrostratInterval}
          isLoadingPbdb={isLoadingPbdb}
          isLoadingGplates={isLoadingGplates}
          isInlinePanel={true}
          onScrubAgeChange={onScrubAgeChange}
          onPeriodFilterChange={onPeriodFilterChange}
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
      className="pwa-dialog-sheet paleomap-dialog-sheet"
      aria-labelledby={headingId}
      data-testid="paleomap_sheet"
      onCancel={(e) => {
        if (onDismiss) {
          e.preventDefault();
          onDismiss();
        }
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <PaleoMapInnerContent
        headingId={headingId}
        focalTaxon={focalTaxon}
        scrubbedAgeMa={scrubbedAgeMa}
        periodFilter={periodFilter}
        liveLocalities={liveLocalities}
        gplatesLandPaths={gplatesLandPaths}
        gplatesSvgPaths={gplatesSvgPaths}
        gplatesAgeMa={gplatesAgeMa}
        macrostratInterval={macrostratInterval}
        isLoadingPbdb={isLoadingPbdb}
        isLoadingGplates={isLoadingGplates}
        isInlinePanel={false}
        onScrubAgeChange={onScrubAgeChange}
        onPeriodFilterChange={onPeriodFilterChange}
        onFetchPbdbLocalities={onFetchPbdbLocalities}
        onFetchGplatesCoastlines={onFetchGplatesCoastlines}
        onSelectLocality={onSelectLocality}
        onDismiss={onDismiss}
      />
    </dialog>
  );
}
