import type { CladeNode, ExplorerState, PaleoLocality } from '../types/lineage.ts';
import { getPaleogeographyEraData } from '../views/paleoOutlines.ts';

interface MapSvgContentProps {
  focal: CladeNode;
  state: ExplorerState;
  isMini?: boolean;
  onSelectLocality?: (loc: PaleoLocality) => void;
}

function MapSvgContent({
  focal,
  state,
  isMini = false,
  onSelectLocality,
}: MapSvgContentProps) {
  const eraData = getPaleogeographyEraData(state.scrubbedAgeMa);

  return (
    <>
      <line
        x1="0"
        y1="180"
        x2="720"
        y2="180"
        stroke="#1e293b"
        strokeDasharray="4 4"
        strokeWidth="1"
      />
      <line
        x1="0"
        y1="90"
        x2="720"
        y2="90"
        stroke="#142033"
        strokeDasharray="2 4"
        strokeWidth="0.8"
      />
      <line
        x1="0"
        y1="270"
        x2="720"
        y2="270"
        stroke="#142033"
        strokeDasharray="2 4"
        strokeWidth="0.8"
      />
      <line
        x1="360"
        y1="0"
        x2="360"
        y2="360"
        stroke="#1e293b"
        strokeDasharray="3 4"
        strokeWidth="1"
      />
      <line
        x1="180"
        y1="0"
        x2="180"
        y2="360"
        stroke="#142033"
        strokeDasharray="2 4"
        strokeWidth="0.8"
      />
      <line
        x1="540"
        y1="0"
        x2="540"
        y2="360"
        stroke="#142033"
        strokeDasharray="2 4"
        strokeWidth="0.8"
      />
      <g dangerouslySetInnerHTML={{ __html: eraData.svgContent }} />
      {state.gplatesSvgPaths.length > 0 && (
        <g className="gplates-overlay" opacity="0.95">
          {state.gplatesSvgPaths.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={isMini ? '1.5' : '1.2'}
            />
          ))}
        </g>
      )}
      {state.liveLocalities.map((loc) => {
        const cx = ((loc.paleoLng + 180) / 360) * 720;
        const cy = ((90 - loc.paleoLat) / 180) * 360;
        const isFocalMatch =
          loc.cladeId === focal.id ||
          loc.taxonName.toLowerCase().includes(focal.scientificName.split(' ')[0].toLowerCase());
        const radius = isMini ? (isFocalMatch ? '5.5' : '3.5') : isFocalMatch ? '7.5' : '5';

        return (
          <g
            key={loc.occurrenceId}
            style={{ cursor: !isMini && onSelectLocality ? 'pointer' : 'default' }}
            role={!isMini && onSelectLocality ? 'button' : undefined}
            tabIndex={!isMini && onSelectLocality ? 0 : undefined}
            onClick={(e) => {
              if (!isMini && onSelectLocality) {
                e.stopPropagation();
                onSelectLocality(loc);
              }
            }}
            onKeyDown={(e) => {
              if (!isMini && onSelectLocality && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onSelectLocality(loc);
              }
            }}
          >
            <title>
              {`${loc.taxonName} (${loc.ageMa} Ma)${loc.formation ? ` — ${loc.formation}` : ''} • Paleo: ${loc.paleoLat.toFixed(1)}°, ${loc.paleoLng.toFixed(1)}° (Click to focus taxon)`}
            </title>
            <circle
              cx={cx.toFixed(1)}
              cy={cy.toFixed(1)}
              r={radius}
              fill={isFocalMatch ? '#fb7185' : '#fbbf24'}
              stroke="#ffffff"
              strokeWidth={isMini ? '1' : '1.5'}
            />
            {!isMini && (
              <text
                x={(cx + 9).toFixed(1)}
                y={(cy + 4).toFixed(1)}
                fill={isFocalMatch ? '#ffffff' : '#cbd5e1'}
                fontSize={isFocalMatch ? '10' : '8.5'}
                fontWeight={isFocalMatch ? '700' : '500'}
              >
                {loc.taxonName} ({loc.ageMa} Ma)
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

export interface PaleoMinimapProps {
  focal: CladeNode;
  state: ExplorerState;
  onOpenPopover: () => void;
}

export function PaleoMinimap({ focal, state, onOpenPopover }: PaleoMinimapProps) {
  const eraData = getPaleogeographyEraData(state.scrubbedAgeMa);

  return (
    <aside
      className="paleo-minimap-card"
      id="paleo-minimap-trigger"
      role="button"
      tabIndex={0}
      title={`Click to expand high-fidelity 2D Paleogeographic Atlas at ${state.scrubbedAgeMa} Ma`}
      aria-label="Expand 2D Paleogeographic Map Popover"
      onClick={(e) => {
        e.stopPropagation();
        onOpenPopover();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenPopover();
        }
      }}
    >
      <div className="paleo-minimap-header">
        <span className="paleo-minimap-title">🗺️ Earth • {state.scrubbedAgeMa} Ma</span>
        <span className="paleo-minimap-badge" title="Click to open large view">
          ⛶ Popover
        </span>
      </div>
      <div className="paleo-minimap-canvas-wrapper">
        <svg viewBox="0 0 720 360" className="paleo-minimap-svg" aria-hidden="true">
          <MapSvgContent focal={focal} state={state} isMini />
        </svg>
      </div>
      <div className="paleo-minimap-caption" title={eraData.configurationName}>
        {eraData.epochLabel}
      </div>
    </aside>
  );
}

export interface PaleoMapPopoverProps {
  focal: CladeNode;
  state: ExplorerState;
  onFetchPbdb: () => void;
  onFetchGplates: () => void;
  onClosePopover: () => void;
  onSelectLocality?: (loc: PaleoLocality) => void;
}

export function PaleoMapPopover({
  focal,
  state,
  onFetchPbdb,
  onFetchGplates,
  onClosePopover,
  onSelectLocality,
}: PaleoMapPopoverProps) {
  const eraData = getPaleogeographyEraData(state.scrubbedAgeMa);

  return (
    <div
      id="paleo-map-popover"
      popover="auto"
      className="paleo-map-popover"
      role="dialog"
      aria-label="2D Paleogeography Large View"
    >
      <div
        id="paleo-map-popover-content"
        style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ flex: 1, minWidth: '240px' }}>
            <h2
              style={{
                fontSize: '1.1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontWeight: 700,
              }}
            >
              <span>
                🗺️ 2D Paleogeographic Map at {state.scrubbedAgeMa} Ma &mdash; {eraData.epochLabel}
              </span>
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              Selected Taxon Context (
              <strong>
                <em>{focal.scientificName}</em>
              </strong>
              , {focal.stratigraphy.earlyAgeMa}–{focal.stratigraphy.lateAgeMa} Ma):{' '}
              {focal.paleogeographySummary}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="action-pill"
              id="btn-fetch-pbdb-popover"
              onClick={onFetchPbdb}
            >
              🔄 Plot Live PBDB Fossils for {focal.scientificName.split(' ')[0]}
            </button>
            <button
              type="button"
              className="action-pill"
              id="btn-fetch-gplates-popover"
              onClick={onFetchGplates}
            >
              🌍 Render Live {Math.min(750, Math.round(state.scrubbedAgeMa))} Ma GPlates
            </button>
            <button
              type="button"
              className="action-pill"
              id="btn-close-map-popover"
              aria-label="Close Paleogeography Map"
              onClick={(e) => {
                e.stopPropagation();
                onClosePopover();
              }}
            >
              ✕ Close
            </button>
          </div>
        </div>

        <div className="paleo-large-map-container">
          <svg
            viewBox="0 0 720 360"
            className="paleo-large-map-svg"
            role="img"
            aria-label={`Equirectangular paleogeographic world map at ${state.scrubbedAgeMa} Ma`}
          >
            <MapSvgContent
              focal={focal}
              state={state}
              isMini={false}
              onSelectLocality={onSelectLocality}
            />
          </svg>
        </div>

        <div className="paleo-map-legend-row">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              flexWrap: 'wrap',
              fontSize: '0.75rem',
            }}
          >
            <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Epoch Context:</span>
            <span style={{ color: 'var(--accent-cyan)' }}>{eraData.configurationName}</span>
          </div>
          <div
            style={{
              display: 'flex',
              gap: '0.75rem',
              alignItems: 'center',
              flexWrap: 'wrap',
              fontSize: '0.74rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: '#fb7185',
                  border: '1px solid #fff',
                }}
              />
              Focal Taxon Locality
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: '#fbbf24',
                  border: '1px solid #fff',
                }}
              />
              Associated Fossils
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span
                style={{
                  width: '14px',
                  height: '2px',
                  background: '#38bdf8',
                  borderRadius: '1px',
                }}
              />
              GPlates Coastlines
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
