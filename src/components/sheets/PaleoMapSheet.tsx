import { useEffect, useId, useRef, type ReactElement } from 'react';
import type { TaxonNode } from '../../domain/contracts.ts';
import {
  PERIOD_BOUNDS,
  ageMaToSlider,
  getTaxonTemporalStatus,
  sliderToAgeMa,
} from '../../domain/geochronology.ts';
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';
import { toCladeTemporalShape } from '../../domain/urlState.ts';
import type {
  GeologicalPeriodFilter,
  PaleoLocality,
} from '../../types/lineage.ts';
import { getPaleogeographyEraData } from '../../views/paleoOutlines.ts';

export interface PaleoMapSheetProps {
  focalTaxon: TaxonNode;
  scrubbedAgeMa: number;
  periodFilter: GeologicalPeriodFilter;
  liveLocalities: readonly PaleoLocality[];
  gplatesSvgPaths: readonly string[];
  gplatesAgeMa: number | null;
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

interface PaleoMapInnerProps {
  headingId: string;
  focalTaxon: TaxonNode;
  scrubbedAgeMa: number;
  periodFilter: GeologicalPeriodFilter;
  liveLocalities: readonly PaleoLocality[];
  gplatesSvgPaths: readonly string[];
  gplatesAgeMa: number | null;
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

function PaleoMapInnerContent({
  headingId,
  focalTaxon,
  scrubbedAgeMa,
  periodFilter,
  liveLocalities,
  gplatesSvgPaths,
  gplatesAgeMa,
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
  const eraData = getPaleogeographyEraData(scrubbedAgeMa);
  const cladeShape = toCladeTemporalShape(focalTaxon);
  const temporalStatus = getTaxonTemporalStatus(cladeShape, {
    periodFilter,
    scrubbedAgeMa,
  });
  const sliderValue = ageMaToSlider(scrubbedAgeMa);
  const genusToken = (focalTaxon.scientificName.split(' ')[0] ?? focalTaxon.scientificName).toLowerCase();

  return (
    <div
      className="paleomap-surface"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: isInlinePanel ? '14px' : '16px 18px',
        maxHeight: isInlinePanel ? undefined : '90dvh',
        overflowY: isInlinePanel ? undefined : 'auto',
      }}
    >
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: '1 1 220px' }}>
          <h1
            id={headingId}
            style={{
              margin: 0,
              fontSize: isInlinePanel ? '1rem' : '1.1rem',
              fontWeight: 800,
              color: 'var(--bio-on-surface, #131d18)',
            }}
          >
            🗺️ 2D Paleogeographic Atlas • {scrubbedAgeMa} Ma
          </h1>
          <div
            style={{
              marginTop: '4px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              fontSize: '0.78rem',
              color: 'var(--bio-on-surface-variant, #405349)',
            }}
          >
            <span>{eraData.epochLabel}</span>
            <span>•</span>
            <span>
              <strong>{getTaxonDisplayName(focalTaxon)}</strong> ({cladeShape.stratigraphy.earlyAgeMa}–{cladeShape.stratigraphy.lateAgeMa} Ma)
            </span>
            <span
              data-testid="paleomap_temporal_badge"
              style={{
                borderRadius: '6px',
                padding: '2px 7px',
                fontSize: '0.7rem',
                fontWeight: 800,
                backgroundColor:
                  temporalStatus.status === 'extant'
                    ? 'rgba(16, 185, 129, 0.16)'
                    : temporalStatus.status === 'extinct'
                      ? 'rgba(244, 63, 94, 0.16)'
                      : 'var(--bio-surface-variant, #e8f1ec)',
                color:
                  temporalStatus.status === 'extant'
                    ? 'var(--bio-extant, #047857)'
                    : temporalStatus.status === 'extinct'
                      ? 'var(--bio-extinct-crimson, #BE123C)'
                      : 'var(--bio-on-surface-variant, #405349)',
              }}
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
            style={{
              minWidth: '48px',
              minHeight: '48px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              color: 'var(--bio-on-surface, #131d18)',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        )}
      </header>

      {/* Deep-Time Scrubber (always mounted to preserve pointer capture) & Period Selector */}
      <div
        style={{
          backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
          borderRadius: '14px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <label
            htmlFor={sliderId}
            style={{
              fontSize: '0.78rem',
              fontWeight: 800,
              color: 'var(--bio-on-surface, #131d18)',
            }}
          >
            Deep-Time Horizon: {scrubbedAgeMa} Ma
          </label>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <label
              htmlFor={periodSelectId}
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              Period:
            </label>
            <select
              id={periodSelectId}
              value={periodFilter}
              onChange={(e) =>
                onPeriodFilterChange(e.target.value as GeologicalPeriodFilter)
              }
              data-testid="paleomap_period_select"
              style={{
                minHeight: '48px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                backgroundColor: 'var(--bio-surface, #ffffff)',
                color: 'var(--bio-on-surface, #131d18)',
                fontSize: '0.78rem',
                fontWeight: 600,
              }}
            >
              {PERIOD_OPTIONS.map((period) => (
                <option key={period} value={period}>
                  {period === 'all' ? 'All Periods (4,200–0 Ma)' : period}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              color: 'var(--bio-on-surface-variant, #405349)',
              whiteSpace: 'nowrap',
            }}
          >
            4,200 Ma
          </span>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={1000}
            step={1}
            value={sliderValue}
            onChange={(e) => {
              const nextAge = sliderToAgeMa(Number(e.target.value));
              onScrubAgeChange(nextAge);
            }}
            aria-label="Geological time scrubber from 4,200 Ma to 0 Ma"
            data-testid="paleomap_age_slider"
            style={{
              flex: 1,
              minHeight: '48px',
              accentColor: 'var(--bio-primary, #10B981)',
              cursor: 'pointer',
            }}
          />
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              color: 'var(--bio-on-surface-variant, #405349)',
              whiteSpace: 'nowrap',
            }}
          >
            0 Ma
          </span>
        </div>
      </div>

      {/* Action Buttons: PBDB + GPlates */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={onFetchPbdbLocalities}
          disabled={isLoadingPbdb}
          data-testid="paleomap_fetch_pbdb_button"
          style={{
            flex: '1 1 200px',
            minHeight: '48px',
            padding: '0 12px',
            borderRadius: '12px',
            border: '1px solid var(--bio-outline, #c4d5cc)',
            backgroundColor: 'var(--bio-surface, #ffffff)',
            color: 'var(--bio-on-surface, #131d18)',
            fontWeight: 700,
            fontSize: '0.78rem',
            cursor: isLoadingPbdb ? 'wait' : 'pointer',
          }}
        >
          {isLoadingPbdb
            ? 'Loading PBDB Fossils...'
            : `🔄 Plot Live PBDB Fossils for ${focalTaxon.scientificName.split(' ')[0]}`}
        </button>

        <button
          type="button"
          onClick={onFetchGplatesCoastlines}
          disabled={isLoadingGplates}
          data-testid="paleomap_fetch_gplates_button"
          style={{
            flex: '1 1 200px',
            minHeight: '48px',
            padding: '0 12px',
            borderRadius: '12px',
            border: '1px solid var(--bio-outline, #c4d5cc)',
            backgroundColor: 'var(--bio-surface, #ffffff)',
            color: 'var(--bio-on-surface, #131d18)',
            fontWeight: 700,
            fontSize: '0.78rem',
            cursor: isLoadingGplates ? 'wait' : 'pointer',
          }}
        >
          {isLoadingGplates
            ? 'Loading GPlates Coastlines...'
            : `🌍 Render Live ${Math.min(750, Math.round(scrubbedAgeMa))} Ma GPlates`}
        </button>
      </div>

      {/* 2D Equirectangular SVG Map (viewBox 0 0 720 360) */}
      <div
        style={{
          borderRadius: '14px',
          overflow: 'hidden',
          border: '1px solid var(--bio-outline, #c4d5cc)',
          backgroundColor: '#07111e',
        }}
      >
        <svg
          viewBox="0 0 720 360"
          role="img"
          aria-label={`Equirectangular paleogeographic world map at ${scrubbedAgeMa} Ma`}
          style={{ display: 'block', width: '100%', height: 'auto' }}
        >
          <line x1="0" y1="180" x2="720" y2="180" stroke="#1e293b" strokeDasharray="4 4" strokeWidth="1" />
          <line x1="0" y1="90" x2="720" y2="90" stroke="#142033" strokeDasharray="2 4" strokeWidth="0.8" />
          <line x1="0" y1="270" x2="720" y2="270" stroke="#142033" strokeDasharray="2 4" strokeWidth="0.8" />
          <line x1="360" y1="0" x2="360" y2="360" stroke="#1e293b" strokeDasharray="3 4" strokeWidth="1" />
          <line x1="180" y1="0" x2="180" y2="360" stroke="#142033" strokeDasharray="2 4" strokeWidth="0.8" />
          <line x1="540" y1="0" x2="540" y2="360" stroke="#142033" strokeDasharray="2 4" strokeWidth="0.8" />

          <g dangerouslySetInnerHTML={{ __html: eraData.svgContent }} />

          {gplatesSvgPaths.length > 0 && (
            <g className="gplates-overlay" opacity="0.95">
              {gplatesSvgPaths.map((d, idx) => (
                <path
                  key={idx}
                  d={d}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.2"
                />
              ))}
            </g>
          )}

          {liveLocalities.map((loc) => {
            const cx = ((loc.paleoLng + 180) / 360) * 720;
            const cy = ((90 - loc.paleoLat) / 180) * 360;
            const isFocalMatch =
              loc.cladeId === focalTaxon.id ||
              loc.taxonName.toLowerCase().includes(genusToken);

            return (
              <g
                key={loc.occurrenceId}
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectLocality(loc)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectLocality(loc);
                  }
                }}
              >
                <title>
                  {`${loc.taxonName} (${loc.ageMa} Ma)${loc.formation ? ` — ${loc.formation}` : ''} • Paleo: ${loc.paleoLat.toFixed(1)}°, ${loc.paleoLng.toFixed(1)}°`}
                </title>
                <circle
                  cx={cx.toFixed(1)}
                  cy={cy.toFixed(1)}
                  r={isFocalMatch ? '7.5' : '5'}
                  fill={isFocalMatch ? '#fb7185' : '#fbbf24'}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <text
                  x={(cx + 9).toFixed(1)}
                  y={(cy + 4).toFixed(1)}
                  fill={isFocalMatch ? '#ffffff' : '#cbd5e1'}
                  fontSize={isFocalMatch ? '10' : '8.5'}
                  fontWeight={isFocalMatch ? '700' : '500'}
                >
                  {loc.taxonName} ({loc.ageMa} Ma)
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Map Legend & Configuration Summary */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap',
          fontSize: '0.74rem',
          color: 'var(--bio-on-surface-variant, #405349)',
        }}
      >
        <span>
          <strong>Configuration:</strong> {eraData.configurationName}
          {gplatesAgeMa !== null ? ` • GPlates live at ${gplatesAgeMa} Ma` : ''}
        </span>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <span>🔴 Focal Locality</span>
          <span>🟡 Associated Fossils ({liveLocalities.length})</span>
          <span>🔵 GPlates Coastlines</span>
        </div>
      </div>

      {/* Clickable Fossil Locality Pills for keyboard/touch convenience */}
      {liveLocalities.length > 0 && (
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
          {liveLocalities.slice(0, 12).map((loc) => (
            <button
              key={loc.occurrenceId}
              type="button"
              onClick={() => onSelectLocality(loc)}
              style={{
                minHeight: '48px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                color: 'var(--bio-on-surface, #131d18)',
                fontSize: '0.74rem',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              📍 {loc.taxonName} ({loc.ageMa} Ma)
            </button>
          ))}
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
  gplatesSvgPaths,
  gplatesAgeMa,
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

    if (!('closedBy' in HTMLDialogElement.prototype)) {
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
        style={{
          backgroundColor: 'var(--bio-surface, #ffffff)',
          border: '1px solid var(--bio-outline, #c4d5cc)',
          borderRadius: '20px',
          overflow: 'hidden',
        }}
      >
        <PaleoMapInnerContent
          headingId={headingId}
          focalTaxon={focalTaxon}
          scrubbedAgeMa={scrubbedAgeMa}
          periodFilter={periodFilter}
          liveLocalities={liveLocalities}
          gplatesSvgPaths={gplatesSvgPaths}
          gplatesAgeMa={gplatesAgeMa}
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
      className="pwa-dialog-sheet"
      aria-labelledby={headingId}
      data-testid="paleomap_sheet"
      onCancel={(e) => {
        if (onDismiss) {
          e.preventDefault();
          onDismiss();
        }
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{
        padding: 0,
        border: '1px solid var(--bio-outline, #c4d5cc)',
        borderRadius: '22px',
        backgroundColor: 'var(--bio-surface, #ffffff)',
        color: 'var(--bio-on-surface, #131d18)',
        width: 'min(96vw, 860px)',
        maxHeight: '92dvh',
        overflow: 'hidden',
        margin: 'auto',
      }}
    >
      <PaleoMapInnerContent
        headingId={headingId}
        focalTaxon={focalTaxon}
        scrubbedAgeMa={scrubbedAgeMa}
        periodFilter={periodFilter}
        liveLocalities={liveLocalities}
        gplatesSvgPaths={gplatesSvgPaths}
        gplatesAgeMa={gplatesAgeMa}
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
