import './styles.css';
import { CANONICAL_CLADES, CANONICAL_SPLITS } from './data/canonicalSplits.ts';
import {
  ALLOWED_SCIENTIFIC_HOSTS,
  fetchGplatesCoastlinesGeoJson,
  fetchPbdbPaleoLocalities,
  getProvenanceLedger,
} from './services/scientificApiClient.ts';
import type { CladeNode, MainStageViewMode, PaleoLocality } from './types/lineage.ts';

/**
 * Interactive Application State for the Focused Main Stage Explorer
 */
interface ExplorerState {
  activeView: MainStageViewMode;
  selectedCladeId: string;
  activeSplitId: string;
  scrubbedAgeMa: number;
  dietFilter: 'all' | 'hypercarnivore' | 'carnivore' | 'herbivore' | 'varied';
  statusFilter: 'all' | 'extinct' | 'extant';
  collapsedCladeIds: Set<string>;
  liveLocalities: PaleoLocality[];
  showSecurityDrawer: boolean;
}

const state: ExplorerState = {
  activeView: 'windows',
  selectedCladeId: 'species_tyrannosaurus_rex',
  activeSplitId: 'split_amniota',
  scrubbedAgeMa: 67.0,
  dietFilter: 'all',
  statusFilter: 'all',
  collapsedCladeIds: new Set<string>(),
  liveLocalities: [
    {
      occurrenceId: 'seed_hell_creek_1',
      taxonName: 'Tyrannosaurus rex',
      modernLat: 47.5,
      modernLng: -106.9,
      paleoLat: 52.4,
      paleoLng: -84.2,
      ageMa: 66.8,
      formation: 'Hell Creek Formation (Montana — Northern Laramidia)',
      paleoContinent: 'Laramidia',
    },
    {
      occurrenceId: 'seed_mcrae_1',
      taxonName: 'Tyrannosaurus mcraeensis',
      modernLat: 33.2,
      modernLng: -107.2,
      paleoLat: 38.9,
      paleoLng: -88.5,
      ageMa: 71.8,
      formation: 'Hall Lake Formation (New Mexico — Southern Laramidia)',
      paleoContinent: 'Laramidia',
    },
    {
      occurrenceId: 'seed_nemegt_1',
      taxonName: 'Tarbosaurus bataar',
      modernLat: 43.5,
      modernLng: 101.0,
      paleoLat: 46.1,
      paleoLng: 114.3,
      ageMa: 68.5,
      formation: 'Nemegt Formation (Mongolia — Eastern Asia)',
      paleoContinent: 'Asiamerica / Eastern Asia',
    },
  ],
  showSecurityDrawer: false,
};

/**
 * Nonlinear Square-Root Timescale Helpers (adopted from PhyLife):
 * Maps 0..350 Ma onto slider 0..1000 with high resolution in the Mesozoic & Cenozoic.
 */
const MAX_AGE_MA = 350.0;
function ageMaToSlider(ageMa: number): number {
  const clamped = Math.max(0, Math.min(MAX_AGE_MA, ageMa));
  return Math.round(Math.sqrt(clamped / MAX_AGE_MA) * 1000);
}
function sliderToAgeMa(sliderVal: number): number {
  const norm = Math.max(0, Math.min(1, sliderVal / 1000));
  return Number((norm * norm * MAX_AGE_MA).toFixed(1));
}

function getLineageChain(cladeId: string): CladeNode[] {
  const chain: CladeNode[] = [];
  let cursor: CladeNode | undefined = CANONICAL_CLADES[cladeId];
  while (cursor) {
    chain.unshift(cursor);
    cursor = cursor.parentId ? CANONICAL_CLADES[cursor.parentId] : undefined;
  }
  return chain;
}

function matchesFilters(node: CladeNode): boolean {
  if (state.dietFilter !== 'all' && node.diet !== state.dietFilter) return false;
  if (state.statusFilter === 'extinct' && !node.extinct) return false;
  if (state.statusFilter === 'extant' && node.extinct) return false;
  return true;
}

function selectClade(cladeId: string): void {
  const node = CANONICAL_CLADES[cladeId];
  if (!node) return;
  state.selectedCladeId = cladeId;
  state.scrubbedAgeMa = Number(
    ((node.stratigraphy.earlyAgeMa + node.stratigraphy.lateAgeMa) / 2).toFixed(1),
  );
  renderApp();
}

function renderRankWindows(focal: CladeNode): string {
  const rankGroups: { label: string; ranks: CladeNode['rank'][] }[] = [
    { label: '1. Deep Clade & Order', ranks: ['clade', 'superorder', 'order', 'suborder'] },
    { label: '2. Superfamily & Family', ranks: ['superfamily', 'family'] },
    { label: '3. Subfamily (Sibling Lineages)', ranks: ['subfamily', 'tribe'] },
    { label: '4. Genus Window', ranks: ['genus'] },
    { label: '5. Species Window', ranks: ['species'] },
  ];

  const allNodes = Object.values(CANONICAL_CLADES).filter(matchesFilters);

  const columnsHtml = rankGroups
    .map((group) => {
      const nodesInColumn = allNodes.filter((n) => group.ranks.includes(n.rank));
      const cardsHtml = nodesInColumn
        .map((n) => {
          const isSelected = n.id === focal.id;
          const isSister = focal.sisterCladeIds.includes(n.id);
          return `
            <div class="clade-card ${isSelected ? 'selected' : ''}" data-select-clade="${n.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong><em>${n.scientificName}</em></strong>
                <span class="badge" style="background:${n.stratigraphy.icsColorHex}33;color:${n.stratigraphy.icsColorHex}">
                  ${n.stratigraphy.earlyAgeMa}–${n.stratigraphy.lateAgeMa} Ma
                </span>
              </div>
              <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.2rem;">${n.commonName}</div>
              <div class="badge-row">
                <span class="badge">${n.rank}</span>
                ${isSister ? '<span class="badge" style="color:var(--accent-emerald);">Sister Lineage</span>' : ''}
                ${n.extinct ? '<span class="badge" style="color:var(--accent-rose);">† Extinct</span>' : '<span class="badge" style="color:var(--accent-emerald);">Extant</span>'}
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <div class="rank-column">
          <div class="rank-header">${group.label}</div>
          ${cardsHtml || '<div style="font-size:0.75rem;color:var(--text-muted);">No matching taxa</div>'}
        </div>
      `;
    })
    .join('');

  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;">
      <div>
        <h2 style="font-size:1.1rem;">🪟 Taxonomic Rank Windows — Focused on <em>${focal.scientificName}</em> (${focal.commonName})</h2>
        <p style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;">
          Diagnostic Synapomorphies: ${focal.diagnosticTraits.join(' • ')}
        </p>
      </div>
    </div>
    <div class="rank-columns">${columnsHtml}</div>
  `;
}

function renderCladeSliceTree(focal: CladeNode): string {
  const chain = getLineageChain(focal.id);
  const rowsHtml = chain
    .map((node, idx) => {
      const siblings = node.sisterCladeIds
        .map((id) => CANONICAL_CLADES[id])
        .filter((s): s is CladeNode => Boolean(s));
      const isCollapsed = state.collapsedCladeIds.has(node.id);
      const children = node.childIds
        .map((id) => CANONICAL_CLADES[id])
        .filter((c): c is CladeNode => Boolean(c));

      return `
        <div style="margin-left:${idx * 1.35}rem;padding:0.6rem 0.85rem;border-left:2px solid ${node.stratigraphy.icsColorHex};background:var(--bg-card);border-radius:0 8px 8px 0;margin-bottom:0.5rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;">
            <div style="cursor:pointer;" data-select-clade="${node.id}">
              <span class="badge">${node.rank.toUpperCase()}</span>
              <strong style="margin-left:0.4rem;">${node.scientificName}</strong>
              <span style="font-size:0.8rem;color:var(--text-muted);margin-left:0.4rem;">${node.commonName} (${node.stratigraphy.earlyAgeMa}–${node.stratigraphy.lateAgeMa} Ma)</span>
            </div>
            <div style="display:flex;gap:0.4rem;align-items:center;">
              <span class="badge" title="Diagnostic Synapomorphy">🧬 ${node.diagnosticTraits[0] ?? 'Clade node'}</span>
              ${
                children.length > 0
                  ? `<button class="action-pill" data-toggle-collapse="${node.id}">${isCollapsed ? '➕ Expand Node' : '➖ Collapse as Single Node'}</button>`
                  : ''
              }
            </div>
          </div>
          ${
            siblings.length > 0
              ? `<div style="margin-top:0.4rem;font-size:0.78rem;color:var(--accent-emerald);">
                  ⚖️ Sibling Lineages at this Fork:
                  ${siblings.map((s) => `<button class="crumb-chip" data-select-clade="${s.id}">vs. ${s.scientificName} (${s.commonName})</button>`).join(' ')}
                 </div>`
              : ''
          }
          ${
            isCollapsed
              ? `<div style="margin-top:0.35rem;font-size:0.76rem;color:var(--accent-amber);">
                  📦 Collapsed as single node (${children.length} immediate child branches hidden)
                 </div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  return `
    <div>
      <h2 style="font-size:1.1rem;">🌿 Clade Slice Tree &amp; Synapomorphy Innovations</h2>
      <p style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;">
        See how <strong>${focal.scientificName}</strong> nests inside its parent clades, inspect sibling branches at every fork, or collapse any family/clade into a single summary node.
      </p>
    </div>
    <div style="margin-top:0.4rem;">${rowsHtml}</div>
  `;
}

function renderSisterCladeSplits(): string {
  const activeSplit =
    CANONICAL_SPLITS.find((s) => s.id === state.activeSplitId) ?? CANONICAL_SPLITS[0];

  const splitTabs = CANONICAL_SPLITS.map(
    (s) => `
      <button class="crumb-chip ${s.id === activeSplit.id ? 'active' : ''}" data-select-split="${s.id}">
        ${s.title} (~${s.divergenceAgeMa} Ma)
      </button>
    `,
  ).join('');

  return `
    <div style="display:flex;flex-direction:column;gap:0.75rem;">
      <div>
        <h2 style="font-size:1.1rem;">⚖️ Sister-Clade Split Inspector ("Fork Landmarks")</h2>
        <p style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;">
          Compare major evolutionary dichotomies side by side: what anatomical innovations define each sibling lineage and who survived.
        </p>
      </div>
      <div class="breadcrumbs">${splitTabs}</div>
      <div style="background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;padding:0.75rem;font-size:0.84rem;">
        <strong>Geological Context (~${activeSplit.divergenceAgeMa} Ma):</strong> ${activeSplit.geologicalContext}
      </div>
      <div class="split-grid">
        <div class="split-branch">
          <h3 style="color:var(--accent-cyan);font-size:1rem;">👈 ${activeSplit.leftBranch.label}</h3>
          <p style="font-size:0.78rem;color:var(--text-muted);margin:0.4rem 0;">Key Synapomorphies (Derived Traits):</p>
          <ul style="padding-left:1.1rem;font-size:0.82rem;line-height:1.5;">
            ${activeSplit.leftBranch.keySynapomorphies.map((t) => `<li>${t}</li>`).join('')}
          </ul>
          <p style="font-size:0.8rem;margin-top:0.65rem;"><strong>Representative Taxa:</strong> ${activeSplit.leftBranch.representativeTaxa.join(', ')}</p>
          <p style="font-size:0.8rem;margin-top:0.35rem;color:var(--accent-emerald);"><strong>Living Descendants:</strong> ${activeSplit.leftBranch.livingDescendants}</p>
          <button class="action-pill" style="margin-top:0.65rem;" data-select-clade="${activeSplit.leftBranch.cladeId}">Focus in Rank Windows &rarr;</button>
        </div>
        <div class="split-branch">
          <h3 style="color:var(--accent-amber);font-size:1rem;">👉 ${activeSplit.rightBranch.label}</h3>
          <p style="font-size:0.78rem;color:var(--text-muted);margin:0.4rem 0;">Key Synapomorphies (Derived Traits):</p>
          <ul style="padding-left:1.1rem;font-size:0.82rem;line-height:1.5;">
            ${activeSplit.rightBranch.keySynapomorphies.map((t) => `<li>${t}</li>`).join('')}
          </ul>
          <p style="font-size:0.8rem;margin-top:0.65rem;"><strong>Representative Taxa:</strong> ${activeSplit.rightBranch.representativeTaxa.join(', ')}</p>
          <p style="font-size:0.8rem;margin-top:0.35rem;color:var(--accent-emerald);"><strong>Living Descendants:</strong> ${activeSplit.rightBranch.livingDescendants}</p>
          <button class="action-pill" style="margin-top:0.65rem;" data-select-clade="${activeSplit.rightBranch.cladeId}">Focus in Rank Windows &rarr;</button>
        </div>
      </div>
    </div>
  `;
}

function render2dPaleoMap(focal: CladeNode): string {
  // Convert paleolat [-90,90] and paleolng [-180,180] to 2D SVG equirectangular [0..720, 0..360]
  const pointsSvg = state.liveLocalities
    .map((loc) => {
      const cx = ((loc.paleoLng + 180) / 360) * 720;
      const cy = ((90 - loc.paleoLat) / 180) * 360;
      return `
        <g>
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="6" fill="#fb7185" stroke="#ffffff" stroke-width="1.5" />
          <text x="${(cx + 9).toFixed(1)}" y="${(cy + 4).toFixed(1)}" fill="#f1f5f9" font-size="10" font-weight="600">
            ${loc.taxonName} (${loc.ageMa} Ma)
          </text>
        </g>
      `;
    })
    .join('');

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
      <div>
        <h2 style="font-size:1.1rem;">🗺️ 2D Paleogeographic Atlas — Earth at ${state.scrubbedAgeMa} Ma (${focal.stratigraphy.period}: ${focal.stratigraphy.stage})</h2>
        <p style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;">
          ${focal.paleogeographySummary}
        </p>
      </div>
      <div style="display:flex;gap:0.5rem;">
        <button class="action-pill" id="btn-fetch-pbdb">🔄 Enrich Fossil Localities (PBDB API)</button>
        <button class="action-pill" id="btn-fetch-gplates">🌍 Fetch ${Math.round(state.scrubbedAgeMa)} Ma Coastlines (GPlates API)</button>
      </div>
    </div>
    <div style="background:#07111e;border:1px solid var(--border-subtle);border-radius:10px;padding:0.75rem;display:flex;flex-direction:column;align-items:center;">
      <svg viewBox="0 0 720 360" style="width:100%;max-height:380px;background:#081629;border-radius:8px;">
        <!-- Equator and Tropics gridlines -->
        <line x1="0" y1="180" x2="720" y2="180" stroke="#1e293b" stroke-dasharray="4 4" />
        <line x1="0" y1="90" x2="720" y2="90" stroke="#1e293b" stroke-dasharray="2 4" />
        <line x1="0" y1="270" x2="720" y2="270" stroke="#1e293b" stroke-dasharray="2 4" />
        <line x1="360" y1="0" x2="360" y2="360" stroke="#1e293b" stroke-dasharray="2 4" />
        <!-- Schematic Paleo-Continents (Laramidia, Western Interior Seaway, Appalachia, Eurasia, Gondwana) -->
        <polygon points="135,55 185,50 198,135 165,145 140,105" fill="#1e3a2f" stroke="#34d399" stroke-width="1" />
        <text x="142" y="88" fill="#34d399" font-size="10" font-weight="600">Laramidia</text>
        <polygon points="212,62 255,60 250,132 215,135" fill="#1e3a2f" stroke="#34d399" stroke-width="1" />
        <text x="216" y="100" fill="#94a3b8" font-size="9">Appalachia</text>
        <text x="186" y="118" fill="#38bdf8" font-size="8">W. Interior Seaway</text>
        <polygon points="385,48 610,52 630,145 410,140" fill="#1e3a2f" stroke="#34d399" stroke-width="1" />
        <text x="480" y="95" fill="#34d399" font-size="10" font-weight="600">Eurasia / Asiamerica</text>
        <polygon points="220,195 310,195 300,310 235,315" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1" />
        <text x="235" y="250" fill="#94a3b8" font-size="10">South America</text>
        <polygon points="355,165 465,170 455,285 365,280" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1" />
        <text x="390" y="225" fill="#94a3b8" font-size="10">Africa</text>
        ${pointsSvg}
      </svg>
    </div>
  `;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const focal = CANONICAL_CLADES[state.selectedCladeId] ?? CANONICAL_CLADES['species_tyrannosaurus_rex'];
  const breadcrumbs = getLineageChain(focal.id);
  const activeTimeMatches = Object.values(CANONICAL_CLADES).filter(
    (c) => c.stratigraphy.earlyAgeMa >= state.scrubbedAgeMa && c.stratigraphy.lateAgeMa <= state.scrubbedAgeMa,
  );

  let mainStageHtml = '';
  if (state.activeView === 'windows') mainStageHtml = renderRankWindows(focal);
  else if (state.activeView === 'tree') mainStageHtml = renderCladeSliceTree(focal);
  else if (state.activeView === 'splits') mainStageHtml = renderSisterCladeSplits();
  else mainStageHtml = render2dPaleoMap(focal);

  const ledger = getProvenanceLedger();

  root.innerHTML = `
    <div class="app-shell">
      <header class="top-bar">
        <div class="brand-group">
          <span class="brand-title">🦖 Clade Explorer</span>
          <span class="badge">${Object.keys(CANONICAL_CLADES).length} Curated Clades</span>
          <button class="crumb-chip" data-select-clade="species_tyrannosaurus_rex">🦖 T. rex &amp; Cousins</button>
          <button class="crumb-chip" data-select-clade="clade_tyrannosauridae">🌿 Tyrannosaurids in Theropods</button>
          <button class="crumb-chip" data-jump-split="split_amniota">⚖️ Synapsids vs. Sauropsids</button>
          <button class="crumb-chip" data-jump-split="split_sauria">⚖️ Archosaurs vs. Lepidosaurs</button>
        </div>
        <nav class="view-switcher" aria-label="Focused Main Stage Switcher">
          <button class="view-btn ${state.activeView === 'windows' ? 'active' : ''}" data-view="windows">🪟 Rank Windows</button>
          <button class="view-btn ${state.activeView === 'tree' ? 'active' : ''}" data-view="tree">🌿 Clade Slice Tree</button>
          <button class="view-btn ${state.activeView === 'splits' ? 'active' : ''}" data-view="splits">⚖️ Sister-Clade Splits</button>
          <button class="view-btn ${state.activeView === 'map' ? 'active' : ''}" data-view="map">🗺️ 2D Paleo Map</button>
        </nav>
      </header>

      <section class="context-bar">
        <div class="breadcrumbs">
          <span style="color:var(--text-muted);margin-right:0.25rem;">Lineage Slice:</span>
          ${breadcrumbs
            .map(
              (node) => `
                <button class="crumb-chip ${node.id === focal.id ? 'active' : ''}" data-select-clade="${node.id}">
                  ${node.scientificName}
                </button>
              `,
            )
            .join('<span>&rarr;</span>')}
        </div>
        <div class="filter-controls">
          <select class="select-pill" id="filter-diet" aria-label="Diet Filter">
            <option value="all" ${state.dietFilter === 'all' ? 'selected' : ''}>Diet: All</option>
            <option value="hypercarnivore" ${state.dietFilter === 'hypercarnivore' ? 'selected' : ''}>Hypercarnivore</option>
            <option value="carnivore" ${state.dietFilter === 'carnivore' ? 'selected' : ''}>Carnivore</option>
            <option value="herbivore" ${state.dietFilter === 'herbivore' ? 'selected' : ''}>Herbivore</option>
          </select>
          <select class="select-pill" id="filter-status" aria-label="Extinction Filter">
            <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>Status: All</option>
            <option value="extinct" ${state.statusFilter === 'extinct' ? 'selected' : ''}>† Extinct Only</option>
            <option value="extant" ${state.statusFilter === 'extant' ? 'selected' : ''}>Living Lineages</option>
          </select>
          <button class="action-pill" id="btn-toggle-security">
            🔒 Security &amp; Provenance (${ledger.length})
          </button>
        </div>
      </section>

      <main class="main-stage">
        ${mainStageHtml}
        ${
          state.showSecurityDrawer
            ? `<section style="margin-top:0.75rem;padding:0.75rem;background:var(--bg-primary);border:1px solid var(--accent-cyan);border-radius:8px;font-size:0.78rem;">
                <strong>🔒 Security Allowlist &amp; Provenance Ledger</strong>
                <div style="color:var(--text-muted);margin-top:0.25rem;">
                  CSP Allowlisted Hosts (${ALLOWED_SCIENTIFIC_HOSTS.size}): ${Array.from(ALLOWED_SCIENTIFIC_HOSTS).join(', ')}
                </div>
                <div style="margin-top:0.4rem;">
                  ${
                    ledger.length === 0
                      ? 'Zero external network calls made (running 100% from offline canonical seed).'
                      : ledger
                          .slice(0, 5)
                          .map((r) => `<div>[${r.status.toUpperCase()}] ${r.sourceApi} (${r.latencyMs}ms, cache=${r.fromCache}) &mdash; ${r.requestUrl}</div>`)
                          .join('')
                  }
                </div>
               </section>`
            : ''
        }
      </main>

      <footer class="timeline-bar">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;flex-wrap:wrap;gap:0.5rem;">
          <div>
            <strong>⏳ Nonlinear &radic;Ma Earth Chronostratigraphic Horizon:</strong>
            <span style="color:var(--accent-cyan);font-weight:700;margin-left:0.35rem;">${state.scrubbedAgeMa} Ma</span>
            <span style="color:var(--text-muted);margin-left:0.5rem;">
              (${activeTimeMatches.length} canonical lineages active at this time slice)
            </span>
          </div>
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
            <button class="crumb-chip" data-age-preset="312">312 Ma Amniote Split</button>
            <button class="crumb-chip" data-age-preset="260">260 Ma Archosaur/Lepidosaur</button>
            <button class="crumb-chip" data-age-preset="235">235 Ma Dinosaur Origin</button>
            <button class="crumb-chip" data-age-preset="75">75 Ma Campanian Laramidia</button>
            <button class="crumb-chip" data-age-preset="67">67 Ma T. rex Maastrichtian</button>
          </div>
        </div>
        <input
          type="range"
          min="0"
          max="1000"
          value="${ageMaToSlider(state.scrubbedAgeMa)}"
          class="timeline-slider"
          id="timeline-scrubber"
          aria-label="Geological Time Horizon Scrubber"
        />
      </footer>
    </div>
  `;

  bindEvents(focal);
}

function bindEvents(focal: CladeNode): void {
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeView = (btn.dataset.view as MainStageViewMode) ?? 'windows';
      renderApp();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-select-clade]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.selectClade;
      if (id) selectClade(id);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-jump-split]').forEach((el) => {
    el.addEventListener('click', () => {
      const splitId = el.dataset.jumpSplit;
      if (splitId) {
        state.activeSplitId = splitId;
        state.activeView = 'splits';
        renderApp();
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-select-split]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.selectSplit) {
        state.activeSplitId = el.dataset.selectSplit;
        renderApp();
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-toggle-collapse]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.toggleCollapse;
      if (!id) return;
      if (state.collapsedCladeIds.has(id)) state.collapsedCladeIds.delete(id);
      else state.collapsedCladeIds.add(id);
      renderApp();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-age-preset]').forEach((el) => {
    el.addEventListener('click', () => {
      state.scrubbedAgeMa = Number(el.dataset.agePreset ?? 67);
      renderApp();
    });
  });

  const slider = document.getElementById('timeline-scrubber') as HTMLInputElement | null;
  slider?.addEventListener('input', () => {
    state.scrubbedAgeMa = sliderToAgeMa(Number(slider.value));
    renderApp();
  });

  const dietSelect = document.getElementById('filter-diet') as HTMLSelectElement | null;
  dietSelect?.addEventListener('change', () => {
    state.dietFilter = dietSelect.value as ExplorerState['dietFilter'];
    renderApp();
  });

  const statusSelect = document.getElementById('filter-status') as HTMLSelectElement | null;
  statusSelect?.addEventListener('change', () => {
    state.statusFilter = statusSelect.value as ExplorerState['statusFilter'];
    renderApp();
  });

  document.getElementById('btn-toggle-security')?.addEventListener('click', () => {
    state.showSecurityDrawer = !state.showSecurityDrawer;
    renderApp();
  });

  document.getElementById('btn-fetch-pbdb')?.addEventListener('click', async () => {
    try {
      const records = await fetchPbdbPaleoLocalities(focal.scientificName);
      if (records.length > 0) {
        state.liveLocalities = records.slice(0, 25);
      }
      state.showSecurityDrawer = true;
      renderApp();
    } catch {
      state.showSecurityDrawer = true;
      renderApp();
    }
  });

  document.getElementById('btn-fetch-gplates')?.addEventListener('click', async () => {
    try {
      await fetchGplatesCoastlinesGeoJson(state.scrubbedAgeMa);
      state.showSecurityDrawer = true;
      renderApp();
    } catch {
      state.showSecurityDrawer = true;
      renderApp();
    }
  });
}

renderApp();
