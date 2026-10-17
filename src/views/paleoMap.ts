import type { CladeNode, ExplorerState } from '../types/lineage.ts';
import { getPaleogeographyEraData } from './paleoOutlines.ts';

/**
 * Builds the SVG markup for the map canvas (Equirectangular 720 x 360).
 */
function buildMapSvgContent(
  focal: CladeNode,
  state: ExplorerState,
  isMini = false,
): string {
  const eraData = getPaleogeographyEraData(state.scrubbedAgeMa);

  const gplatesOverlaySvg =
    state.gplatesSvgPaths.length > 0
      ? `<g class="gplates-overlay" opacity="0.95">
          ${state.gplatesSvgPaths
            .map((d) => `<path d="${d}" fill="none" stroke="#38bdf8" stroke-width="${isMini ? '1.5' : '1.2'}" />`)
            .join('')}
         </g>`
      : '';

  const pointsSvg = state.liveLocalities
    .map((loc) => {
      const cx = ((loc.paleoLng + 180) / 360) * 720;
      const cy = ((90 - loc.paleoLat) / 180) * 360;
      const isFocalMatch =
        loc.cladeId === focal.id ||
        loc.taxonName.toLowerCase().includes(focal.scientificName.split(' ')[0].toLowerCase());
      const radius = isMini ? (isFocalMatch ? '5.5' : '3.5') : (isFocalMatch ? '7.5' : '5');
      const textLabel =
        !isMini
          ? `<text
              x="${(cx + 9).toFixed(1)}"
              y="${(cy + 4).toFixed(1)}"
              fill="${isFocalMatch ? '#ffffff' : '#cbd5e1'}"
              font-size="${isFocalMatch ? '10' : '8.5'}"
              font-weight="${isFocalMatch ? '700' : '500'}"
            >
              ${loc.taxonName} (${loc.ageMa} Ma)
            </text>`
          : '';

      return `
        <g>
          <circle
            cx="${cx.toFixed(1)}"
            cy="${cy.toFixed(1)}"
            r="${radius}"
            fill="${isFocalMatch ? '#fb7185' : '#fbbf24'}"
            stroke="#ffffff"
            stroke-width="${isMini ? '1' : '1.5'}"
          />
          ${textLabel}
        </g>
      `;
    })
    .join('');

  return `
    <line x1="0" y1="180" x2="720" y2="180" stroke="#1e293b" stroke-dasharray="4 4" stroke-width="1" />
    <line x1="0" y1="90" x2="720" y2="90" stroke="#142033" stroke-dasharray="2 4" stroke-width="0.8" />
    <line x1="0" y1="270" x2="720" y2="270" stroke="#142033" stroke-dasharray="2 4" stroke-width="0.8" />
    <line x1="360" y1="0" x2="360" y2="360" stroke="#1e293b" stroke-dasharray="3 4" stroke-width="1" />
    <line x1="180" y1="0" x2="180" y2="360" stroke="#142033" stroke-dasharray="2 4" stroke-width="0.8" />
    <line x1="540" y1="0" x2="540" y2="360" stroke="#142033" stroke-dasharray="2 4" stroke-width="0.8" />
    ${eraData.svgContent}
    ${gplatesOverlaySvg}
    ${pointsSvg}
  `;
}

/**
 * Renders the compact 2D Paleogeography Mini-Map Card for the bottom-right corner of the content panel.
 */
export function renderPaleoMinimap(focal: CladeNode, state: ExplorerState): string {
  const eraData = getPaleogeographyEraData(state.scrubbedAgeMa);

  return `
    <aside
      class="paleo-minimap-card"
      id="paleo-minimap-trigger"
      role="button"
      tabindex="0"
      popovertarget="paleo-map-popover"
      title="Click to expand high-fidelity 2D Paleogeographic Atlas at ${state.scrubbedAgeMa} Ma"
      aria-label="Expand 2D Paleogeographic Map Popover"
    >
      <div class="paleo-minimap-header">
        <span class="paleo-minimap-title">
          🗺️ Earth • ${state.scrubbedAgeMa} Ma
        </span>
        <span class="paleo-minimap-badge" title="Click to open large view">
          ⛶ Popover
        </span>
      </div>
      <div class="paleo-minimap-canvas-wrapper">
        <svg viewBox="0 0 720 360" class="paleo-minimap-svg" aria-hidden="true">
          ${buildMapSvgContent(focal, state, true)}
        </svg>
      </div>
      <div class="paleo-minimap-caption" title="${eraData.configurationName}">
        ${eraData.epochLabel}
      </div>
    </aside>
  `;
}

/**
 * Inner HTML of the large Paleogeography popover view.
 */
export function renderPaleoMapInner(focal: CladeNode, state: ExplorerState): string {
  const eraData = getPaleogeographyEraData(state.scrubbedAgeMa);

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
      <div style="flex:1;min-width:240px;">
        <h2 style="font-size:1.1rem;display:flex;align-items:center;gap:0.4rem;font-weight:700;">
          <span>🗺️ 2D Paleogeographic Map at ${state.scrubbedAgeMa} Ma &mdash; ${eraData.epochLabel}</span>
        </h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.25rem;">
          Selected Taxon Context (<strong><em>${focal.scientificName}</em></strong>, ${focal.stratigraphy.earlyAgeMa}–${focal.stratigraphy.lateAgeMa} Ma): ${focal.paleogeographySummary}
        </p>
      </div>
      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
        <button class="action-pill" id="btn-fetch-pbdb-popover">
          🔄 Plot Live PBDB Fossils for ${focal.scientificName.split(' ')[0]}
        </button>
        <button class="action-pill" id="btn-fetch-gplates-popover">
          🌍 Render Live ${Math.min(750, Math.round(state.scrubbedAgeMa))} Ma GPlates
        </button>
        <button class="action-pill" id="btn-close-map-popover" aria-label="Close Paleogeography Map">✕ Close</button>
      </div>
    </div>

    <div class="paleo-large-map-container">
      <svg viewBox="0 0 720 360" class="paleo-large-map-svg" role="img" aria-label="Equirectangular paleogeographic world map at ${state.scrubbedAgeMa} Ma">
        ${buildMapSvgContent(focal, state, false)}
      </svg>
    </div>

    <div class="paleo-map-legend-row">
      <div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;font-size:0.75rem;">
        <span style="color:var(--text-muted);font-weight:600;">Epoch Context:</span>
        <span style="color:var(--accent-cyan);">${eraData.configurationName}</span>
      </div>
      <div style="display:flex;gap:0.75rem;align-items:center;flex-wrap:wrap;font-size:0.74rem;">
        <span style="display:inline-flex;align-items:center;gap:0.3rem;">
          <span style="width:8px;height:8px;border-radius:50%;background:#fb7185;border:1px solid #fff;"></span>
          Focal Taxon Locality
        </span>
        <span style="display:inline-flex;align-items:center;gap:0.3rem;">
          <span style="width:8px;height:8px;border-radius:50%;background:#fbbf24;border:1px solid #fff;"></span>
          Associated Fossils
        </span>
        <span style="display:inline-flex;align-items:center;gap:0.3rem;">
          <span style="width:14px;height:2px;background:#38bdf8;border-radius:1px;"></span>
          GPlates Coastlines
        </span>
      </div>
    </div>
  `;
}

/**
 * Standalone Popover containing the large view.
 */
export function renderPaleoMapPopover(focal: CladeNode, state: ExplorerState): string {
  return `
    <div
      id="paleo-map-popover"
      popover="auto"
      class="paleo-map-popover"
      role="dialog"
      aria-label="2D Paleogeography Large View"
    >
      <div id="paleo-map-popover-content" style="display:flex;flex-direction:column;gap:0.85rem;">
        ${renderPaleoMapInner(focal, state)}
      </div>
    </div>
  `;
}

