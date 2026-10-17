import './styles.css';
import {
  CANONICAL_CLADES,
  SEED_PALEO_LOCALITIES,
} from './data/canonicalSplits.ts';
import { registerExtendedTaxa } from './data/extendedTaxa.ts';
import {
  PERIOD_BOUNDS,
  ageMaToGeologicalPeriod,
  ageMaToSlider,
  getCladeGeologicalPeriod,
  getRepresentativeAgeMa,
  getTaxonTemporalStatus,
  sliderToAgeMa,
} from './domain/geochronology.ts';
import {
  getAncestorIds,
  matchesSearchQuery,
} from './domain/phylogeny.ts';
import {
  ALLOWED_SCIENTIFIC_HOSTS,
  clearScientificCache,
  fetchAndGraftPbdbTaxon,
  fetchGplatesCoastlinesSvgPaths,
  fetchPbdbPaleoLocalities,
  fetchPhylopicSilhouette,
  getProvenanceLedger,
  restorePersistedGraftedNodes,
} from './services/scientificApiClient.ts';
import {
  fetchWikimediaBatchThumbnails,
  hasResolvedTaxonThumbnail,
  resolveTaxonThumbnail,
} from './services/thumbnailService.ts';
import type {
  CladeNode,
  ExplorerState,
  GeologicalPeriodFilter,
  MainStageViewMode,
  TaxonMediaThumbnail,
} from './types/lineage.ts';
import {
  getImgClassForThumb,
  getSourceBadgeText,
} from './views/taxonThumb.ts';
import { renderLineageZoomStage } from './views/lineageZoom.ts';
import { renderLevelMatrix } from './views/levelMatrix.ts';
import {
  renderPaleoMapInner,
  renderPaleoMapPopover,
  renderPaleoMinimap,
} from './views/paleoMap.ts';
import { renderSisterCladeSplits } from './views/sisterSplits.ts';
import {
  renderLandmarksPopoverInner,
  renderOmniSearchInlineActions,
} from './views/landmarksPopover.ts';

// Register Denisovans, Hominin relatives, Megalodon, Woolly Mammoth, Trilobite & restore persisted discoveries
registerExtendedTaxa();
restorePersistedGraftedNodes();

const state: ExplorerState = {
  activeView: 'zoom',
  selectedCladeId: 'species_tyrannosaurus_rex',
  compareCladeId: 'species_falco_peregrinus',
  nameQuery: '',
  periodFilter: 'Cretaceous',
  scrubbedAgeMa: 67.0,
  activeSplitId: 'split_amniota',
  liveLocalities: [...SEED_PALEO_LOCALITIES],
  gplatesSvgPaths: [],
  gplatesAgeMa: null,
  focalSilhouette: null,
  showSecurityDrawer: false,
  statusMessage: null,
};

const pendingHydrationIds = new Set<string>();
let hydrationTimerId: ReturnType<typeof setTimeout> | null = null;
let thumbnailObserver: IntersectionObserver | null = null;
let prewarmScheduled = false;

function patchTaxonThumbnailInDom(cladeId: string, media: TaxonMediaThumbnail): void {
  const imgs = document.querySelectorAll<HTMLImageElement>(
    `img[data-taxon-thumb-id="${cladeId}"]`,
  );
  const badges = document.querySelectorAll<HTMLElement>(
    `span[data-taxon-badge-id="${cladeId}"]`,
  );

  badges.forEach((badge) => {
    badge.textContent = getSourceBadgeText(media);
    badge.classList.toggle('is-photo', media.source === 'WikimediaCommons');
  });

  imgs.forEach((img) => {
    img.removeAttribute('data-taxon-needs-hydration');
    const frame = img.closest<HTMLElement>('.taxon-thumb-frame');
    if (frame) {
      const node = CANONICAL_CLADES[cladeId];
      const tempLabel = node ? `${getTaxonTemporalStatus(node, state).label} • ` : '';
      frame.title = `${tempLabel}${media.attribution} (${media.license})`;
    }
    if (img.src === media.imageUrl) return;

    const preload = new Image();
    preload.decoding = 'async';
    preload.onload = () => {
      img.src = media.imageUrl;
      img.className = getImgClassForThumb(media);
    };
    preload.src = media.imageUrl;
  });
}

async function flushPendingThumbnailHydration(): Promise<void> {
  hydrationTimerId = null;
  if (pendingHydrationIds.size === 0) return;

  const ids = Array.from(pendingHydrationIds);
  pendingHydrationIds.clear();

  const nodes = ids
    .map((id) => CANONICAL_CLADES[id])
    .filter((n): n is CladeNode => Boolean(n));
  if (nodes.length === 0) return;

  try {
    const batchResolved = await fetchWikimediaBatchThumbnails(nodes, 160);
    for (const [id, thumb] of batchResolved.entries()) {
      patchTaxonThumbnailInDom(id, thumb);
    }

    const missedNodes = nodes.filter((n) => !batchResolved.has(n.id)).slice(0, 3);
    for (const missed of missedNodes) {
      const resolved = await resolveTaxonThumbnail(missed, getAncestorIds(missed.id));
      patchTaxonThumbnailInDom(missed.id, resolved);
    }
  } catch {
    // Offline fallback SVG silhouettes remain in place seamlessly
  }
}

function queueTaxonForHydration(cladeId: string): void {
  if (hasResolvedTaxonThumbnail(cladeId)) return;
  pendingHydrationIds.add(cladeId);
  if (!hydrationTimerId) {
    hydrationTimerId = setTimeout(() => {
      void flushPendingThumbnailHydration();
    }, 45);
  }
}

function observeVisibleTaxonThumbnails(): void {
  document.querySelectorAll<HTMLImageElement>('img[data-fallback-src]').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        const fb = img.dataset.fallbackSrc;
        if (fb && img.src !== fb) {
          img.src = fb;
          img.className = 'taxon-thumb-img is-silhouette';
        }
      },
      { once: true },
    );
  });

  if (thumbnailObserver) {
    thumbnailObserver.disconnect();
  }

  const unhydratedImgs = document.querySelectorAll<HTMLImageElement>(
    'img[data-taxon-needs-hydration="true"]',
  );
  if (unhydratedImgs.length === 0) return;

  if (typeof IntersectionObserver !== 'undefined') {
    thumbnailObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLImageElement;
            const cladeId = target.dataset.taxonThumbId;
            thumbnailObserver?.unobserve(target);
            if (cladeId) {
              queueTaxonForHydration(cladeId);
            }
          }
        }
      },
      { rootMargin: '180px 0px' },
    );

    unhydratedImgs.forEach((img) => thumbnailObserver?.observe(img));
  } else {
    unhydratedImgs.forEach((img) => {
      const cladeId = img.dataset.taxonThumbId;
      if (cladeId) queueTaxonForHydration(cladeId);
    });
  }

  if (!prewarmScheduled) {
    prewarmScheduled = true;
    setTimeout(() => {
      const remaining = Object.values(CANONICAL_CLADES).filter(
        (n) => !hasResolvedTaxonThumbnail(n.id),
      );
      if (remaining.length > 0) {
        void fetchWikimediaBatchThumbnails(remaining, 160).then((batchMap) => {
          for (const [id, thumb] of batchMap.entries()) {
            patchTaxonThumbnailInDom(id, thumb);
          }
        });
      }
    }, 900);
  }
}

function selectClade(cladeId: string, options?: { syncPeriod?: boolean }): void {
  const node = CANONICAL_CLADES[cladeId];
  if (!node) return;
  state.selectedCladeId = cladeId;
  state.scrubbedAgeMa = getRepresentativeAgeMa(node);
  if (options?.syncPeriod || state.periodFilter !== 'all') {
    state.periodFilter = getCladeGeologicalPeriod(node);
  }
  state.focalSilhouette = null;
  renderApp();

  void resolveTaxonThumbnail(node, getAncestorIds(node.id)).then((thumb) => {
    patchTaxonThumbnailInDom(node.id, thumb);
  });

  void fetchPhylopicSilhouette(node.scientificName).then((sil) => {
    if (state.selectedCladeId === cladeId && sil) {
      state.focalSilhouette = sil;
    }
  });
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const focal =
    CANONICAL_CLADES[state.selectedCladeId] ?? CANONICAL_CLADES['species_tyrannosaurus_rex'];

  let mainStageHtml = '';
  if (state.activeView === 'zoom') mainStageHtml = renderLineageZoomStage(focal, state);
  else if (state.activeView === 'windows') mainStageHtml = renderLevelMatrix(focal, state);
  else mainStageHtml = renderSisterCladeSplits(state);

  const ledger = getProvenanceLedger();
  const activeTimeMatches = Object.values(CANONICAL_CLADES).filter(
    (c) =>
      c.stratigraphy.earlyAgeMa >= state.scrubbedAgeMa &&
      c.stratigraphy.lateAgeMa <= state.scrubbedAgeMa,
  );

  const topBarHtml = `
    <div class="brand-group">
      <span class="brand-title">🦖 Clade Explorer</span>
      ${
        state.statusMessage
          ? `<span class="badge" style="color:var(--accent-emerald);">${state.statusMessage}</span>`
          : `<span class="badge" title="90 connected lineages from 4,200 Ma LUCA to 0 Ma Modern">${Object.keys(CANONICAL_CLADES).length} Lineages</span>`
      }
    </div>

    <div class="omni-search-shell" id="omni-search-box">
      <span class="omni-search-icon" aria-hidden="true">🔍</span>
      <input
        id="input-taxon-name"
        class="omni-search-input"
        type="text"
        placeholder="Search Denisovans, T-rex, Mammoth, LUCA — or click for ⭐ Landmarks..."
        value="${state.nameQuery.replace(/"/g, '&quot;')}"
        aria-label="Search species, genera, families, or focus to open Landmarks"
        autocomplete="off"
      />
      <div class="omni-search-inline-actions" id="omni-search-inline-actions">
        ${renderOmniSearchInlineActions(state)}
      </div>
      <div id="landmarks-popover" popover="auto" class="landmarks-popover">
        <div id="landmarks-popover-content" style="display:flex;flex-direction:column;gap:0.75rem;">
          ${renderLandmarksPopoverInner(focal, state)}
        </div>
      </div>
    </div>

    <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;justify-self:end;">
      <nav class="view-switcher" aria-label="Main Stage Mode Toggle">
        <button class="view-btn ${state.activeView === 'zoom' ? 'active' : ''}" data-view="zoom">
          🔭 Lineage Zoom
        </button>
        <button class="view-btn ${state.activeView === 'windows' ? 'active' : ''}" data-view="windows">
          🪟 Level Matrix
        </button>
        <button class="view-btn ${state.activeView === 'splits' ? 'active' : ''}" data-view="splits">
          ⚖️ Key Splits
        </button>
      </nav>
      <button class="action-pill" id="btn-toggle-security">
        🔒 Audit (${ledger.length})
      </button>
    </div>
  `;

  const securityDrawerHtml = state.showSecurityDrawer
    ? `<section style="padding:0.75rem;background:var(--bg-primary);border:1px solid var(--accent-cyan);border-radius:8px;font-size:0.78rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>🔒 Security Allowlist &amp; Provenance Ledger</strong>
          <button class="action-pill" id="btn-clear-cache">🗑️ Clear Local Cache</button>
        </div>
        <div style="color:var(--text-muted);margin-top:0.25rem;">
          CSP Allowlisted Hosts (${ALLOWED_SCIENTIFIC_HOSTS.size}): ${Array.from(ALLOWED_SCIENTIFIC_HOSTS).join(', ')}
        </div>
        <div style="margin-top:0.4rem;">
          ${
            ledger.length === 0
              ? 'Zero external network calls made (running 100% from offline canonical seed).'
              : ledger
                  .slice(0, 8)
                  .map((r) => `<div>[${r.status.toUpperCase()}] ${r.sourceApi} (${r.latencyMs}ms, cache=${r.fromCache}) &mdash; ${r.requestUrl}</div>`)
                  .join('')
          }
        </div>
       </section>`
    : '';

  const timelineHeaderHtml = `
    <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
      <strong>⏳ Earth Timeline:</strong>
      <span style="color:var(--accent-cyan);font-weight:700;">${state.scrubbedAgeMa} Ma</span>
      <select
        id="select-period-filter"
        class="select-pill"
        aria-label="Geological Period Filter"
        style="width:auto;"
      >
        <option value="all" ${state.periodFilter === 'all' ? 'selected' : ''}>🌍 All Earth History (4,200–0 Ma)</option>
        <option value="Precambrian" ${state.periodFilter === 'Precambrian' ? 'selected' : ''}>Precambrian (4,200–541 Ma)</option>
        <option value="Cambrian" ${state.periodFilter === 'Cambrian' ? 'selected' : ''}>Cambrian (541–485 Ma)</option>
        <option value="Ordovician-Silurian" ${state.periodFilter === 'Ordovician-Silurian' ? 'selected' : ''}>Ordovician–Silurian (485–419 Ma)</option>
        <option value="Devonian" ${state.periodFilter === 'Devonian' ? 'selected' : ''}>Devonian (419–359 Ma)</option>
        <option value="Carboniferous" ${state.periodFilter === 'Carboniferous' ? 'selected' : ''}>Carboniferous (359–299 Ma)</option>
        <option value="Permian" ${state.periodFilter === 'Permian' ? 'selected' : ''}>Permian (299–252 Ma)</option>
        <option value="Triassic" ${state.periodFilter === 'Triassic' ? 'selected' : ''}>Triassic (252–201 Ma)</option>
        <option value="Jurassic" ${state.periodFilter === 'Jurassic' ? 'selected' : ''}>Jurassic (201–145 Ma)</option>
        <option value="Cretaceous" ${state.periodFilter === 'Cretaceous' ? 'selected' : ''}>Cretaceous (145–66 Ma)</option>
        <option value="Paleogene-Neogene" ${state.periodFilter === 'Paleogene-Neogene' ? 'selected' : ''}>Paleogene–Neogene (66–2.6 Ma)</option>
        <option value="Quaternary-Modern" ${state.periodFilter === 'Quaternary-Modern' ? 'selected' : ''}>Quaternary &amp; Modern (2.6–0 Ma)</option>
      </select>
      <span style="color:var(--text-muted);font-size:0.75rem;">
        (${activeTimeMatches.length} active at ${state.scrubbedAgeMa} Ma)
      </span>
      <span style="display:inline-flex;align-items:center;gap:0.35rem;margin-left:0.25rem;font-size:0.7rem;">
        <span class="badge badge-emerald" title="Images appear in full color when the taxon existed during the selected period/time">● Color = Extant in Period</span>
        <span class="badge" style="color:#94a3b8;border-color:rgba(148,163,184,0.4);" title="Images appear grayscale when the taxon had not yet evolved at this period/time">⏳ Gray = Not Yet Evolved</span>
        <span class="badge badge-crimson" title="Images appear crimson red when the taxon was already extinct by this period/time">† Red = Extinct by Period</span>
      </span>
    </div>
    <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
      <button class="crumb-chip ${state.scrubbedAgeMa >= 2000 ? 'active' : ''}" data-age-preset="4200">4,200 Ma LUCA</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 541 && state.scrubbedAgeMa > 485 ? 'active' : ''}" data-age-preset="508">508 Ma Cambrian</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 419 && state.scrubbedAgeMa > 358.9 ? 'active' : ''}" data-age-preset="375">375 Ma Tiktaalik</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 298.9 && state.scrubbedAgeMa > 251.9 ? 'active' : ''}" data-age-preset="280">280 Ma Permian</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 251.9 && state.scrubbedAgeMa > 201.4 ? 'active' : ''}" data-age-preset="215">215 Ma Triassic</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 201.4 && state.scrubbedAgeMa > 145 ? 'active' : ''}" data-age-preset="152">152 Ma Jurassic</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 145 && state.scrubbedAgeMa >= 66 ? 'active' : ''}" data-age-preset="67">67 Ma Late Cretaceous</button>
      <button class="crumb-chip ${state.scrubbedAgeMa < 2.58 && state.scrubbedAgeMa > 0.01 ? 'active' : ''}" data-age-preset="0.15">0.15 Ma Denisovans</button>
      <button class="crumb-chip ${state.scrubbedAgeMa === 0 ? 'active' : ''}" data-age-preset="0">0 Ma Modern</button>
    </div>
  `;

  // If the user is actively dragging the timeline slider, update surrounding panels in place
  // so the range input never loses pointer capture mid-drag.
  const activeSlider = document.getElementById('timeline-scrubber') as HTMLInputElement | null;
  if (activeSlider && document.activeElement === activeSlider) {
    const topBarEl = root.querySelector('.top-bar');
    const mainStageEl = root.querySelector('.main-stage');
    const timelineHeaderEl = document.getElementById('timeline-header-row');
    const minimapMount = document.getElementById('paleo-minimap-mount');
    const mapPopoverContent = document.getElementById('paleo-map-popover-content');
    if (topBarEl && mainStageEl && timelineHeaderEl) {
      topBarEl.innerHTML = topBarHtml;
      mainStageEl.innerHTML = `${mainStageHtml}${securityDrawerHtml}`;
      timelineHeaderEl.innerHTML = timelineHeaderHtml;
      if (minimapMount) {
        minimapMount.innerHTML = renderPaleoMinimap(focal, state);
      }
      if (mapPopoverContent) {
        mapPopoverContent.innerHTML = renderPaleoMapInner(focal, state);
      }
      bindEvents(focal, true);
      observeVisibleTaxonThumbnails();
      return;
    }
  }

  root.innerHTML = `
    <div class="app-shell">
      <header class="top-bar">
        ${topBarHtml}
      </header>

      <div class="content-panel-shell">
        <main class="main-stage">
          ${mainStageHtml}
          ${securityDrawerHtml}
        </main>
        <div id="paleo-minimap-mount" class="paleo-minimap-mount">
          ${renderPaleoMinimap(focal, state)}
        </div>
        ${renderPaleoMapPopover(focal, state)}
      </div>

      <footer class="timeline-bar">
        <div id="timeline-header-row" style="display:flex;justify-content:space-between;align-items:center;font-size:0.8rem;flex-wrap:wrap;gap:0.5rem;">
          ${timelineHeaderHtml}
        </div>
        <div class="timeline-slider-row">
          <span class="timeline-endpoint-label">⬅ 4,200 Ma (Origin of Life)</span>
          <input
            type="range"
            min="0"
            max="1000"
            value="${ageMaToSlider(state.scrubbedAgeMa)}"
            class="timeline-slider"
            id="timeline-scrubber"
            aria-label="Geological Time Horizon Scrubber (4,200 Ma Origin of Life on left to 0 Ma Modern Present on right)"
          />
          <span class="timeline-endpoint-label">0 Ma (Modern Present) ➡</span>
        </div>
      </footer>
    </div>
  `;

  bindEvents(focal, false);
  observeVisibleTaxonThumbnails();
}

function positionPopoverFallback(triggerEl: HTMLElement, popoverEl: HTMLElement): void {
  if ('anchorName' in document.documentElement.style) return;
  const rect = triggerEl.getBoundingClientRect();
  const popWidth = Math.min(920, window.innerWidth * 0.94);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - popWidth - 12));
  const top = Math.min(rect.bottom + 8, window.innerHeight - 120);
  popoverEl.style.position = 'fixed';
  popoverEl.style.inset = 'auto';
  popoverEl.style.top = `${top}px`;
  popoverEl.style.left = `${left}px`;
  popoverEl.style.margin = '0';
}

function openLandmarksPopover(): void {
  const popoverEl = document.getElementById('landmarks-popover') as (HTMLElement & {
    showPopover?: () => void;
  }) | null;
  const anchorEl =
    document.getElementById('omni-search-box') ?? document.getElementById('btn-landmarks-popover');
  if (!popoverEl || !anchorEl) return;
  positionPopoverFallback(anchorEl, popoverEl);
  if (typeof popoverEl.showPopover === 'function') {
    try {
      if (!popoverEl.matches(':popover-open')) {
        popoverEl.showPopover();
      }
    } catch {
      // Ignore if already open
    }
  } else {
    popoverEl.classList.add(':popover-open');
  }
}

function closeLandmarksPopover(): void {
  const popoverEl = document.getElementById('landmarks-popover') as (HTMLElement & {
    hidePopover?: () => void;
  }) | null;
  if (!popoverEl) return;
  if (typeof popoverEl.hidePopover === 'function') {
    try {
      popoverEl.hidePopover();
    } catch {
      // Ignore if already closed
    }
  }
  popoverEl.classList.remove(':popover-open');
}

function openMapPopover(): void {
  const popoverEl = document.getElementById('paleo-map-popover') as (HTMLElement & {
    showPopover?: () => void;
  }) | null;
  if (!popoverEl) return;
  if (typeof popoverEl.showPopover === 'function') {
    try {
      if (!popoverEl.matches(':popover-open')) {
        popoverEl.showPopover();
      }
    } catch {
      // Ignore if already open
    }
  } else {
    popoverEl.classList.add(':popover-open');
  }
}

function closeMapPopover(): void {
  const popoverEl = document.getElementById('paleo-map-popover') as (HTMLElement & {
    hidePopover?: () => void;
  }) | null;
  if (!popoverEl) return;
  if (typeof popoverEl.hidePopover === 'function') {
    try {
      popoverEl.hidePopover();
    } catch {
      // Ignore if already closed
    }
  }
  popoverEl.classList.remove(':popover-open');
}


function bindPopoverInnerEvents(focal: CladeNode): void {
  document.querySelectorAll<HTMLElement>('[data-select-landmark]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.selectLandmark;
      if (id) {
        state.nameQuery = '';
        closeLandmarksPopover();
        selectClade(id, { syncPeriod: true });
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-pick-search]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.pickSearch;
      if (id) {
        state.nameQuery = '';
        closeLandmarksPopover();
        selectClade(id, { syncPeriod: true });
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-trigger-live-lookup]').forEach((el) => {
    el.addEventListener('click', () => {
      void runLiveTaxonLookup(focal);
    });
  });

  document.getElementById('btn-close-landmarks-popover')?.addEventListener('click', () => {
    closeLandmarksPopover();
  });

  document.getElementById('btn-popover-all-periods')?.addEventListener('click', () => {
    state.periodFilter = 'all';
    renderApp();
    openLandmarksPopover();
  });
}

function bindOmniSearchInlineEvents(focal: CladeNode): void {
  document.getElementById('btn-clear-search')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.nameQuery = '';
    const input = document.getElementById('input-taxon-name') as HTMLInputElement | null;
    if (input) {
      input.value = '';
      input.focus();
    }
    const popoverContent = document.getElementById('landmarks-popover-content');
    if (popoverContent) {
      popoverContent.innerHTML = renderLandmarksPopoverInner(focal, state);
      bindPopoverInnerEvents(focal);
    }
    const inlineActions = document.getElementById('omni-search-inline-actions');
    if (inlineActions) {
      inlineActions.innerHTML = renderOmniSearchInlineActions(state);
      bindOmniSearchInlineEvents(focal);
    }
    openLandmarksPopover();
  });

  document.getElementById('btn-live-pbdb-search')?.addEventListener('click', () => {
    void runLiveTaxonLookup(focal);
  });
}

async function runLiveTaxonLookup(focal: CladeNode): Promise<void> {
  const query = state.nameQuery.trim() || focal.scientificName;
  closeLandmarksPopover();
  state.statusMessage = `Resolving "${query}" via Local / PBDB / GBIF...`;
  renderApp();
  try {
    const grafted = await fetchAndGraftPbdbTaxon(query);
    if (grafted) {
      state.nameQuery = '';
      state.statusMessage = `Focused on ${grafted.scientificName} (${grafted.rank})!`;
      selectClade(grafted.id, { syncPeriod: true });
    } else {
      state.statusMessage = `No taxon match found for "${query}".`;
      renderApp();
    }
  } catch {
    state.statusMessage = `External lookup offline; using local canonical graph.`;
    renderApp();
  }
}

function bindEvents(focal: CladeNode, skipSliderBind = false): void {
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeView = (btn.dataset.view as MainStageViewMode) ?? 'zoom';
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

  const omniBox = document.getElementById('omni-search-box');
  const landmarksTrigger = document.getElementById('btn-landmarks-popover');
  const landmarksPopover = document.getElementById('landmarks-popover');
  if (omniBox && landmarksPopover) {
    landmarksPopover.addEventListener('beforetoggle', () => {
      positionPopoverFallback(omniBox, landmarksPopover);
    });
    if (!('popover' in HTMLElement.prototype) && landmarksTrigger) {
      landmarksTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        positionPopoverFallback(omniBox, landmarksPopover);
        landmarksPopover.classList.toggle(':popover-open');
      });
    }
  }

  bindPopoverInnerEvents(focal);
  bindOmniSearchInlineEvents(focal);

  document.querySelectorAll<HTMLElement>('[data-select-split]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.selectSplit) {
        state.activeSplitId = el.dataset.selectSplit;
        renderApp();
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-age-preset]').forEach((el) => {
    el.addEventListener('click', () => {
      const age = Number(el.dataset.agePreset ?? 67);
      state.scrubbedAgeMa = age;
      state.periodFilter = ageMaToGeologicalPeriod(age);
      renderApp();
    });
  });

  const mrcaSelect = document.getElementById('select-mrca-compare') as HTMLSelectElement | null;
  mrcaSelect?.addEventListener('change', () => {
    state.compareCladeId = mrcaSelect.value;
    renderApp();
  });

  const nameInput = document.getElementById('input-taxon-name') as HTMLInputElement | null;
  // Auto-open the Landmarks & Search popover whenever the user focuses or clicks the search input
  nameInput?.addEventListener('focus', () => {
    openLandmarksPopover();
  });
  nameInput?.addEventListener('click', () => {
    openLandmarksPopover();
  });

  nameInput?.addEventListener('input', () => {
    state.nameQuery = nameInput.value;
    const popoverContent = document.getElementById('landmarks-popover-content');
    if (popoverContent) {
      popoverContent.innerHTML = renderLandmarksPopoverInner(focal, state);
      bindPopoverInnerEvents(focal);
    }
    const inlineActions = document.getElementById('omni-search-inline-actions');
    if (inlineActions) {
      inlineActions.innerHTML = renderOmniSearchInlineActions(state);
      bindOmniSearchInlineEvents(focal);
    }
    openLandmarksPopover();
    if (state.activeView === 'windows') {
      const mainStageEl = document.querySelector('.main-stage');
      if (mainStageEl) {
        mainStageEl.innerHTML = renderLevelMatrix(focal, state);
        mainStageEl.querySelectorAll<HTMLElement>('[data-select-clade]').forEach((el) => {
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = el.dataset.selectClade;
            if (id) selectClade(id);
          });
        });
        observeVisibleTaxonThumbnails();
      }
    }
  });

  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLandmarksPopover();
      nameInput.blur();
      return;
    }
    if (e.key === 'Enter' && state.nameQuery.trim()) {
      const localHit = Object.values(CANONICAL_CLADES).find((n) =>
        matchesSearchQuery(n, state.nameQuery),
      );
      if (localHit) {
        state.nameQuery = '';
        closeLandmarksPopover();
        selectClade(localHit.id, { syncPeriod: true });
      } else {
        void runLiveTaxonLookup(focal);
      }
    }
  });

  const periodSelect = document.getElementById('select-period-filter') as HTMLSelectElement | null;
  periodSelect?.addEventListener('change', () => {
    state.periodFilter = periodSelect.value as GeologicalPeriodFilter;
    if (state.periodFilter !== 'all') {
      const [maxAge, minAge] = PERIOD_BOUNDS[state.periodFilter];
      if (getCladeGeologicalPeriod(focal) !== state.periodFilter) {
        const firstPresetInPeriod = Object.values(CANONICAL_CLADES).find(
          (c) => Boolean(c.presetLabel) && getCladeGeologicalPeriod(c) === state.periodFilter,
        );
        if (firstPresetInPeriod) {
          selectClade(firstPresetInPeriod.id, { syncPeriod: true });
          return;
        }
      }
      state.scrubbedAgeMa = Number(((maxAge + minAge) / 2).toFixed(1));
    }
    renderApp();
  });

  if (!skipSliderBind) {
    const slider = document.getElementById('timeline-scrubber') as HTMLInputElement | null;
    slider?.addEventListener('input', () => {
      const nextAge = sliderToAgeMa(Number(slider.value));
      state.scrubbedAgeMa = nextAge;
      state.periodFilter = ageMaToGeologicalPeriod(nextAge);
      renderApp();
    });
  }

  document.getElementById('btn-toggle-security')?.addEventListener('click', () => {
    state.showSecurityDrawer = !state.showSecurityDrawer;
    renderApp();
  });

  document.getElementById('btn-clear-cache')?.addEventListener('click', () => {
    clearScientificCache();
    state.gplatesSvgPaths = [];
    state.statusMessage = 'Cleared local API & grafted taxon cache.';
    renderApp();
  });


  const minimapTrigger = document.getElementById('paleo-minimap-trigger');
  if (minimapTrigger) {
    minimapTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openMapPopover();
    });
    minimapTrigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMapPopover();
      }
    });
  }

  document.getElementById('btn-close-map-popover')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeMapPopover();
  });

  document.getElementById('btn-fetch-pbdb-popover')?.addEventListener('click', async () => {
    try {
      const genusOrTaxon = focal.scientificName.split('(')[0].trim().split(' ')[0];
      const records = await fetchPbdbPaleoLocalities(genusOrTaxon);
      if (records.length > 0) {
        state.liveLocalities = records.slice(0, 30);
        state.statusMessage = `Plotted ${records.length} PBDB fossil localities for ${genusOrTaxon}.`;
      }
      state.showSecurityDrawer = true;
      renderApp();
      openMapPopover();
    } catch {
      state.showSecurityDrawer = true;
      renderApp();
      openMapPopover();
    }
  });

  document.getElementById('btn-fetch-gplates-popover')?.addEventListener('click', async () => {
    try {
      const targetAge = Math.min(750, Math.round(state.scrubbedAgeMa));
      const paths = await fetchGplatesCoastlinesSvgPaths(targetAge);
      state.gplatesSvgPaths = paths;
      state.gplatesAgeMa = targetAge;
      state.statusMessage = `Rendered ${paths.length} GPlates tectonic coastline vectors at ${targetAge} Ma.`;
      state.showSecurityDrawer = true;
      renderApp();
      openMapPopover();
    } catch {
      state.showSecurityDrawer = true;
      renderApp();
      openMapPopover();
    }
  });
}

selectClade(state.selectedCladeId, { syncPeriod: true });
