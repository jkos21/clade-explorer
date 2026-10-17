import type { CladeNode, ExplorerState } from '../types/lineage.ts';

export function render2dPaleoMap(focal: CladeNode, state: ExplorerState): string {
  const age = state.scrubbedAgeMa;
  let configurationName = 'Modern Cenozoic Continents (0–66 Ma)';
  let mapPolygonsSvg = '';

  if (age > 541) {
    configurationName = 'Precambrian Cratons, Rodinia / Pannotia & Global Primordial Ocean (4,200–541 Ma)';
    mapPolygonsSvg = `
      <polygon points="240,120 470,115 495,255 255,265" fill="#2b1e3a" stroke="#a78bfa" stroke-width="1.5" />
      <polygon points="120,190 220,185 235,310 110,305" fill="#1e293b" stroke="#64748b" stroke-width="1.5" />
      <text x="360" y="195" fill="#cbd5e1" font-size="14" font-weight="700" text-anchor="middle">RODINIA / PANNOTIA SUPERCONTINENT</text>
      <text x="360" y="70" fill="#38bdf8" font-size="13" font-style="italic" text-anchor="middle">Global Mirovia / Panthalassa Ocean</text>
    `;
  } else if (age > 251.9) {
    configurationName = 'Late Paleozoic Supercontinent Pangaea & Panthalassa Superocean (252–541 Ma)';
    mapPolygonsSvg = `
      <polygon points="280,85 460,95 500,265 330,285 260,205" fill="#1b2a47" stroke="#38bdf8" stroke-width="1.5" />
      <text x="380" y="180" fill="#ffffff" font-size="16" font-weight="700" text-anchor="middle">PANGAEA SUPERCONTINENT</text>
      <text x="140" y="180" fill="#38bdf8" font-size="13" font-style="italic">Panthalassa Ocean</text>
      <text x="560" y="195" fill="#34d399" font-size="12">Tethys Ocean</text>
    `;
  } else if (age > 145) {
    configurationName = 'Mesozoic Laurasia & Gondwana Splitting (145–252 Ma)';
    mapPolygonsSvg = `
      <polygon points="170,85 340,75 365,165 210,175" fill="#1b2a47" stroke="#38bdf8" stroke-width="1.5" />
      <text x="260" y="130" fill="#ffffff" font-size="13" font-weight="700">LAURASIA</text>
      <polygon points="310,195 510,185 480,315 320,305" fill="#1b2a47" stroke="#38bdf8" stroke-width="1.5" />
      <text x="400" y="255" fill="#ffffff" font-size="13" font-weight="700">GONDWANA</text>
      <text x="420" y="145" fill="#34d399" font-size="12">Expanding Tethys Sea</text>
    `;
  } else if (age > 66) {
    configurationName = 'Late Cretaceous Island Continents (Laramidia, Appalachia, Gondwana Fragments) (66–145 Ma)';
    mapPolygonsSvg = `
      <polygon points="120,75 190,70 195,195 130,205" fill="#1e3a5f" stroke="#38bdf8" stroke-width="1.5" />
      <text x="135" y="140" fill="#ffffff" font-size="11" font-weight="700">Laramidia</text>
      <polygon points="215,80 290,75 285,190 220,195" fill="#1e3a5f" stroke="#38bdf8" stroke-width="1.5" />
      <text x="228" y="140" fill="#ffffff" font-size="11" font-weight="700">Appalachia</text>
      <line x1="205" y1="65" x2="205" y2="210" stroke="#0284c7" stroke-width="4" stroke-dasharray="6 4" />
      <text x="205" y="55" fill="#38bdf8" font-size="9.5" text-anchor="middle">Western Interior Seaway</text>
      <polygon points="175,215 260,215 240,320 185,310" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <polygon points="350,165 440,165 430,300 340,290" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <polygon points="410,75 570,75 585,185 425,180" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
    `;
  } else {
    mapPolygonsSvg = `
      <polygon points="120,65 260,65 240,185 140,185" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <text x="180" y="125" fill="#cbd5e1" font-size="11">North America</text>
      <polygon points="200,195 280,195 250,315 210,310" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <text x="220" y="255" fill="#cbd5e1" font-size="11">South America</text>
      <polygon points="330,70 570,70 560,185 340,180" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <text x="440" y="125" fill="#cbd5e1" font-size="11">Eurasia</text>
      <polygon points="340,185 450,185 435,310 345,300" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <text x="380" y="245" fill="#cbd5e1" font-size="11">Africa</text>
      <polygon points="500,210 590,210 580,295 510,295" fill="#1e293b" stroke="#64748b" stroke-width="1.2" />
      <text x="530" y="255" fill="#cbd5e1" font-size="11">Australia</text>
    `;
  }

  const gplatesOverlaySvg =
    state.gplatesSvgPaths.length > 0
      ? `<g class="gplates-overlay" opacity="0.95">
          ${state.gplatesSvgPaths
            .map((d) => `<path d="${d}" fill="none" stroke="#38bdf8" stroke-width="1.15" />`)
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
      return `
        <g>
          <circle
            cx="${cx.toFixed(1)}"
            cy="${cy.toFixed(1)}"
            r="${isFocalMatch ? '7.5' : '5'}"
            fill="${isFocalMatch ? '#fb7185' : '#fbbf24'}"
            stroke="#ffffff"
            stroke-width="1.5"
          />
          <text
            x="${(cx + 10).toFixed(1)}"
            y="${(cy + 4).toFixed(1)}"
            fill="${isFocalMatch ? '#ffffff' : '#cbd5e1'}"
            font-size="${isFocalMatch ? '10.5' : '9'}"
            font-weight="${isFocalMatch ? '700' : '500'}"
          >
            ${loc.taxonName} (${loc.ageMa} Ma)
          </text>
        </g>
      `;
    })
    .join('');

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
      <div>
        <h2 style="font-size:1.05rem;">
          🗺️ 2D Paleogeographic Map at ${state.scrubbedAgeMa} Ma &mdash; ${configurationName}
        </h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.2rem;">
          Selected Taxon Context (<strong><em>${focal.scientificName}</em></strong>, ${focal.stratigraphy.earlyAgeMa}–${focal.stratigraphy.lateAgeMa} Ma): ${focal.paleogeographySummary}
        </p>
      </div>
      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
        <button class="action-pill" id="btn-fetch-pbdb">🔄 Plot Live PBDB Fossils for ${focal.scientificName.split(' ')[0]}</button>
        <button class="action-pill" id="btn-fetch-gplates">🌍 Render Live ${Math.min(750, Math.round(state.scrubbedAgeMa))} Ma GPlates Coastlines</button>
      </div>
    </div>
    <div style="background:#07111e;border:1px solid var(--border-subtle);border-radius:10px;padding:0.75rem;display:flex;flex-direction:column;align-items:center;">
      <svg viewBox="0 0 720 360" style="width:100%;max-height:390px;background:#081629;border-radius:8px;">
        <line x1="0" y1="180" x2="720" y2="180" stroke="#1e293b" stroke-dasharray="4 4" />
        <line x1="0" y1="90" x2="720" y2="90" stroke="#1e293b" stroke-dasharray="2 4" />
        <line x1="0" y1="270" x2="720" y2="270" stroke="#1e293b" stroke-dasharray="2 4" />
        <line x1="360" y1="0" x2="360" y2="360" stroke="#1e293b" stroke-dasharray="2 4" />
        ${mapPolygonsSvg}
        ${gplatesOverlaySvg}
        ${pointsSvg}
      </svg>
    </div>
  `;
}
