import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LandmarksPopoverContent,
  OmniSearchInlineActions,
} from './components/LandmarksPopover.tsx';
import { LevelMatrixStage } from './components/LevelMatrixStage.tsx';
import { LineageZoomStage } from './components/LineageZoomStage.tsx';
import { PaleoMapPopover, PaleoMinimap } from './components/PaleoMap.tsx';
import { SisterSplitsStage } from './components/SisterSplitsStage.tsx';
import { notifyTaxonThumbnailHydrated } from './components/TaxonThumb.tsx';
import {
  CANONICAL_CLADES,
  SEED_PALEO_LOCALITIES,
} from './data/canonicalSplits.ts';
import {
  PERIOD_BOUNDS,
  ageMaToGeologicalPeriod,
  ageMaToSlider,
  getCladeGeologicalPeriod,
  getRepresentativeAgeMa,
  sliderToAgeMa,
} from './domain/geochronology.ts';
import {
  getAncestorIds,
  matchesSearchQuery,
} from './domain/phylogeny.ts';
import {
  formatExplorerUrlSearch,
  parseExplorerUrlSearch,
  resolveCladeIdFromParam,
} from './domain/urlState.ts';
import {
  ALLOWED_SCIENTIFIC_HOSTS,
  clearScientificCache,
  fetchAndGraftPbdbTaxon,
  fetchGplatesCoastlinesSvgPaths,
  fetchPbdbPaleoLocalities,
  fetchPhylopicSilhouette,
  getProvenanceLedger,
} from './services/scientificApiClient.ts';
import { resolveTaxonThumbnail } from './services/thumbnailService.ts';
import type {
  CladeNode,
  ExplorerState,
  GeologicalPeriodFilter,
  MainStageViewMode,
} from './types/lineage.ts';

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

const AGE_PRESETS: { age: number; label: string; isActive: (age: number) => boolean }[] = [
  { age: 4200, label: '4,200 Ma LUCA', isActive: (a) => a >= 2000 },
  { age: 508, label: '508 Ma Cambrian', isActive: (a) => a <= 541 && a > 485 },
  { age: 375, label: '375 Ma Tiktaalik', isActive: (a) => a <= 419 && a > 358.9 },
  { age: 280, label: '280 Ma Permian', isActive: (a) => a <= 298.9 && a > 251.9 },
  { age: 215, label: '215 Ma Triassic', isActive: (a) => a <= 251.9 && a > 201.4 },
  { age: 152, label: '152 Ma Jurassic', isActive: (a) => a <= 201.4 && a > 145 },
  { age: 67, label: '67 Ma Late Cretaceous', isActive: (a) => a <= 145 && a >= 66 },
  { age: 0.15, label: '0.15 Ma Denisovans', isActive: (a) => a < 2.58 && a > 0.01 },
  { age: 0, label: '0 Ma Modern', isActive: (a) => a === 0 },
];

export function App() {
  const [state, setState] = useState<ExplorerState>(() => {
    const initialNode = CANONICAL_CLADES['species_tyrannosaurus_rex'];
    const baseState: ExplorerState = {
      activeView: 'zoom',
      selectedCladeId: 'species_tyrannosaurus_rex',
      compareCladeId: 'species_falco_peregrinus',
      nameQuery: '',
      periodFilter: initialNode ? getCladeGeologicalPeriod(initialNode) : 'Cretaceous',
      scrubbedAgeMa: initialNode ? getRepresentativeAgeMa(initialNode) : 67.0,
      activeSplitId: 'split_amniota',
      liveLocalities: [...SEED_PALEO_LOCALITIES],
      gplatesSvgPaths: [],
      gplatesAgeMa: null,
      focalSilhouette: null,
      showSecurityDrawer: false,
      statusMessage: null,
    };
    if (typeof window !== 'undefined' && window.location.search) {
      const fromUrl = parseExplorerUrlSearch(window.location.search);
      return { ...baseState, ...fromUrl };
    }
    return baseState;
  });

  const omniBoxRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const landmarksPopoverRef = useRef<HTMLDivElement | null>(null);
  const prevNavKeyRef = useRef<string>('');
  const isPopStateUpdateRef = useRef<boolean>(false);

  const openLandmarksPopover = useCallback(() => {
    const popoverEl = landmarksPopoverRef.current as
      | (HTMLDivElement & { showPopover?: () => void })
      | null;
    const anchorEl = omniBoxRef.current ?? document.getElementById('btn-landmarks-popover');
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
  }, []);

  const closeLandmarksPopover = useCallback(() => {
    const popoverEl = landmarksPopoverRef.current as
      | (HTMLDivElement & { hidePopover?: () => void })
      | null;
    if (!popoverEl) return;
    if (typeof popoverEl.hidePopover === 'function') {
      try {
        popoverEl.hidePopover();
      } catch {
        // Ignore if already closed
      }
    }
    popoverEl.classList.remove(':popover-open');
  }, []);

  const openMapPopover = useCallback(() => {
    const popoverEl = document.getElementById('paleo-map-popover') as
      | (HTMLElement & { showPopover?: () => void })
      | null;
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
  }, []);

  const closeMapPopover = useCallback(() => {
    const popoverEl = document.getElementById('paleo-map-popover') as
      | (HTMLElement & { hidePopover?: () => void })
      | null;
    if (!popoverEl) return;
    if (typeof popoverEl.hidePopover === 'function') {
      try {
        popoverEl.hidePopover();
      } catch {
        // Ignore if already closed
      }
    }
    popoverEl.classList.remove(':popover-open');
  }, []);

  const selectClade = useCallback(
    (cladeId: string, options?: { syncPeriod?: boolean; clearQuery?: boolean }) => {
      const node = CANONICAL_CLADES[cladeId];
      if (!node) return;
      setState((prev) => ({
        ...prev,
        selectedCladeId: cladeId,
        scrubbedAgeMa: getRepresentativeAgeMa(node),
        periodFilter:
          options?.syncPeriod || prev.periodFilter !== 'all'
            ? getCladeGeologicalPeriod(node)
            : prev.periodFilter,
        nameQuery: options?.clearQuery ? '' : prev.nameQuery,
        focalSilhouette: null,
      }));

      void resolveTaxonThumbnail(node, getAncestorIds(node.id)).then((thumb) => {
        notifyTaxonThumbnailHydrated(node.id, thumb);
      });

      void fetchPhylopicSilhouette(node.scientificName).then((sil) => {
        if (sil) {
          setState((prev) =>
            prev.selectedCladeId === cladeId ? { ...prev, focalSilhouette: sil } : prev,
          );
        }
      });
    },
    [],
  );

  useEffect(() => {
    const initialNode = CANONICAL_CLADES[state.selectedCladeId];
    if (!initialNode) return;
    void resolveTaxonThumbnail(initialNode, getAncestorIds(initialNode.id)).then((thumb) => {
      notifyTaxonThumbnailHydrated(initialNode.id, thumb);
    });
    void fetchPhylopicSilhouette(initialNode.scientificName).then((sil) => {
      if (sil) {
        setState((prev) =>
          prev.selectedCladeId === initialNode.id ? { ...prev, focalSilhouette: sil } : prev,
        );
      }
    });
    // Only run on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const omniBox = omniBoxRef.current;
    const landmarksPopover = landmarksPopoverRef.current;
    if (!omniBox || !landmarksPopover) return;
    const handleBeforeToggle = () => {
      positionPopoverFallback(omniBox, landmarksPopover);
    };
    landmarksPopover.addEventListener('beforetoggle', handleBeforeToggle);
    return () => {
      landmarksPopover.removeEventListener('beforetoggle', handleBeforeToggle);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const fromUrl = parseExplorerUrlSearch(window.location.search);
      isPopStateUpdateRef.current = true;
      setState((prev) => ({
        ...prev,
        ...fromUrl,
      }));
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = formatExplorerUrlSearch({
      selectedCladeId: state.selectedCladeId,
      activeView: state.activeView,
      scrubbedAgeMa: state.scrubbedAgeMa,
      periodFilter: state.periodFilter,
      activeSplitId: state.activeSplitId,
      compareCladeId: state.compareCladeId,
    });
    const navKey = `${state.selectedCladeId}|${state.activeView}|${state.activeSplitId}|${state.compareCladeId}`;
    if (isPopStateUpdateRef.current) {
      isPopStateUpdateRef.current = false;
      prevNavKeyRef.current = navKey;
      return;
    }
    if (window.location.search === nextSearch) {
      prevNavKeyRef.current = navKey;
      return;
    }
    if (prevNavKeyRef.current && prevNavKeyRef.current !== navKey) {
      window.history.pushState(null, '', nextSearch);
    } else {
      window.history.replaceState(null, '', nextSearch);
    }
    prevNavKeyRef.current = navKey;
  }, [
    state.selectedCladeId,
    state.activeView,
    state.scrubbedAgeMa,
    state.periodFilter,
    state.activeSplitId,
    state.compareCladeId,
  ]);

  const focal: CladeNode =
    CANONICAL_CLADES[state.selectedCladeId] ?? CANONICAL_CLADES['species_tyrannosaurus_rex'];

  const runLiveTaxonLookup = useCallback(async () => {
    const query = state.nameQuery.trim() || focal.scientificName;
    closeLandmarksPopover();
    setState((prev) => ({
      ...prev,
      statusMessage: `Resolving "${query}" via Local / PBDB / GBIF...`,
    }));
    try {
      const grafted = await fetchAndGraftPbdbTaxon(query);
      if (grafted) {
        setState((prev) => ({
          ...prev,
          nameQuery: '',
          statusMessage: `Focused on ${grafted.scientificName} (${grafted.rank})!`,
        }));
        selectClade(grafted.id, { syncPeriod: true, clearQuery: true });
      } else {
        setState((prev) => ({
          ...prev,
          statusMessage: `No taxon match found for "${query}".`,
        }));
      }
    } catch {
      setState((prev) => ({
        ...prev,
        statusMessage: 'External lookup offline; using local canonical graph.',
      }));
    }
  }, [state.nameQuery, focal.scientificName, closeLandmarksPopover, selectClade]);

  const handleFetchPbdbLocalities = useCallback(async () => {
    try {
      const genusOrTaxon = focal.scientificName.split('(')[0].trim().split(' ')[0];
      const records = await fetchPbdbPaleoLocalities(genusOrTaxon);
      setState((prev) => ({
        ...prev,
        liveLocalities: records.length > 0 ? records.slice(0, 30) : prev.liveLocalities,
        statusMessage:
          records.length > 0
            ? `Plotted ${records.length} PBDB fossil localities for ${genusOrTaxon}.`
            : prev.statusMessage,
        showSecurityDrawer: true,
      }));
      openMapPopover();
    } catch {
      setState((prev) => ({ ...prev, showSecurityDrawer: true }));
      openMapPopover();
    }
  }, [focal.scientificName, openMapPopover]);

  const handleFetchGplates = useCallback(async () => {
    try {
      const targetAge = Math.min(750, Math.round(state.scrubbedAgeMa));
      const paths = await fetchGplatesCoastlinesSvgPaths(targetAge);
      setState((prev) => ({
        ...prev,
        gplatesSvgPaths: paths,
        gplatesAgeMa: targetAge,
        statusMessage: `Rendered ${paths.length} GPlates tectonic coastline vectors at ${targetAge} Ma.`,
        showSecurityDrawer: true,
      }));
      openMapPopover();
    } catch {
      setState((prev) => ({ ...prev, showSecurityDrawer: true }));
      openMapPopover();
    }
  }, [state.scrubbedAgeMa, openMapPopover]);

  const ledger = getProvenanceLedger();
  const activeTimeMatches = Object.values(CANONICAL_CLADES).filter(
    (c) =>
      c.stratigraphy.earlyAgeMa >= state.scrubbedAgeMa &&
      c.stratigraphy.lateAgeMa <= state.scrubbedAgeMa,
  );

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <span className="brand-title">🦖 Clade Explorer</span>
          {state.statusMessage ? (
            <span className="badge" style={{ color: 'var(--accent-emerald)' }}>
              {state.statusMessage}
            </span>
          ) : (
            <span
              className="badge"
              title="90 connected lineages from 4,200 Ma LUCA to 0 Ma Modern"
            >
              {Object.keys(CANONICAL_CLADES).length} Lineages
            </span>
          )}
        </div>

        <div className="omni-search-shell" id="omni-search-box" ref={omniBoxRef}>
          <span className="omni-search-icon" aria-hidden="true">
            🔍
          </span>
          <input
            ref={nameInputRef}
            id="input-taxon-name"
            className="omni-search-input"
            type="text"
            placeholder="Search Denisovans, T-rex, Mammoth, LUCA — or click for ⭐ Landmarks..."
            value={state.nameQuery}
            aria-label="Search species, genera, families, or focus to open Landmarks"
            autoComplete="off"
            onFocus={() => openLandmarksPopover()}
            onClick={() => openLandmarksPopover()}
            onChange={(e) => {
              const nextVal = e.target.value;
              setState((prev) => ({ ...prev, nameQuery: nextVal }));
              openLandmarksPopover();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                closeLandmarksPopover();
                nameInputRef.current?.blur();
                return;
              }
              if (e.key === 'Enter' && state.nameQuery.trim()) {
                const localHit = Object.values(CANONICAL_CLADES).find((n) =>
                  matchesSearchQuery(n, state.nameQuery),
                );
                if (localHit) {
                  closeLandmarksPopover();
                  selectClade(localHit.id, { syncPeriod: true, clearQuery: true });
                } else {
                  void runLiveTaxonLookup();
                }
              }
            }}
          />
          <div className="omni-search-inline-actions" id="omni-search-inline-actions">
            <OmniSearchInlineActions
              state={state}
              onClearSearch={() => {
                setState((prev) => ({ ...prev, nameQuery: '' }));
                nameInputRef.current?.focus();
                openLandmarksPopover();
              }}
              onLiveLookup={() => {
                void runLiveTaxonLookup();
              }}
              onTogglePopoverFallback={() => {
                if (omniBoxRef.current && landmarksPopoverRef.current) {
                  positionPopoverFallback(omniBoxRef.current, landmarksPopoverRef.current);
                  landmarksPopoverRef.current.classList.toggle(':popover-open');
                }
              }}
            />
          </div>
          <div
            ref={landmarksPopoverRef}
            id="landmarks-popover"
            popover="auto"
            className="landmarks-popover"
          >
            <div
              id="landmarks-popover-content"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
            >
              <LandmarksPopoverContent
                focal={focal}
                state={state}
                onSelectLandmark={(cladeId) => {
                  closeLandmarksPopover();
                  selectClade(cladeId, { syncPeriod: true, clearQuery: true });
                }}
                onLiveLookup={() => {
                  void runLiveTaxonLookup();
                }}
                onShowAllPeriods={() => {
                  setState((prev) => ({ ...prev, periodFilter: 'all' }));
                  openLandmarksPopover();
                }}
                onClosePopover={closeLandmarksPopover}
              />
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            flexWrap: 'wrap',
            justifySelf: 'end',
          }}
        >
          <nav className="view-switcher" aria-label="Main Stage Mode Toggle">
            {(
              [
                { mode: 'zoom', label: '🔭 Lineage Zoom' },
                { mode: 'windows', label: '🪟 Level Matrix' },
                { mode: 'splits', label: '⚖️ Key Splits' },
              ] as { mode: MainStageViewMode; label: string }[]
            ).map(({ mode, label }) => (
              <button
                key={mode}
                type="button"
                className={`view-btn ${state.activeView === mode ? 'active' : ''}`}
                data-view={mode}
                onClick={() => setState((prev) => ({ ...prev, activeView: mode }))}
              >
                {label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="action-pill"
            id="btn-copy-share-url"
            title="Copy deep-link URL for current taxon, view, and geological age"
            onClick={() => {
              if (typeof window === 'undefined') return;
              const shareUrl = window.location.href;
              void navigator.clipboard?.writeText(shareUrl);
              setState((prev) => ({
                ...prev,
                statusMessage: `Copied link for ${focal.scientificName} (${state.scrubbedAgeMa} Ma)!`,
              }));
            }}
          >
            🔗 Share
          </button>
          <button
            type="button"
            className="action-pill"
            id="btn-toggle-security"
            onClick={() =>
              setState((prev) => ({ ...prev, showSecurityDrawer: !prev.showSecurityDrawer }))
            }
          >
            🔒 Audit ({ledger.length})
          </button>
        </div>
      </header>

      <div className="content-panel-shell">
        <main className="main-stage">
          {state.activeView === 'zoom' && (
            <LineageZoomStage
              focal={focal}
              state={state}
              onSelectClade={(id) => selectClade(id)}
              onChangeCompareClade={(compareCladeId) =>
                setState((prev) => ({ ...prev, compareCladeId }))
              }
            />
          )}
          {state.activeView === 'windows' && (
            <LevelMatrixStage
              focal={focal}
              state={state}
              onSelectClade={(id) => selectClade(id)}
            />
          )}
          {state.activeView === 'splits' && (
            <SisterSplitsStage
              state={state}
              onSelectSplit={(activeSplitId) =>
                setState((prev) => ({ ...prev, activeSplitId }))
              }
              onSelectClade={(id) => selectClade(id)}
            />
          )}

          {state.showSecurityDrawer && (
            <section
              style={{
                padding: '0.75rem',
                background: 'var(--bg-primary)',
                border: '1px solid var(--accent-cyan)',
                borderRadius: '8px',
                fontSize: '0.78rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <strong>🔒 Security Allowlist &amp; Provenance Ledger</strong>
                <button
                  type="button"
                  className="action-pill"
                  id="btn-clear-cache"
                  onClick={() => {
                    clearScientificCache();
                    setState((prev) => ({
                      ...prev,
                      gplatesSvgPaths: [],
                      statusMessage: 'Cleared local API & grafted taxon cache.',
                    }));
                  }}
                >
                  🗑️ Clear Local Cache
                </button>
              </div>
              <div style={{ color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                CSP Allowlisted Hosts ({ALLOWED_SCIENTIFIC_HOSTS.size}):{' '}
                {Array.from(ALLOWED_SCIENTIFIC_HOSTS).join(', ')}
              </div>
              <div style={{ marginTop: '0.4rem' }}>
                {ledger.length === 0
                  ? 'Zero external network calls made (running 100% from offline canonical seed).'
                  : ledger.slice(0, 8).map((r) => (
                      <div key={r.id}>
                        [{r.status.toUpperCase()}] {r.sourceApi} ({r.latencyMs}ms, cache=
                        {String(r.fromCache)}) &mdash; {r.requestUrl}
                      </div>
                    ))}
              </div>
            </section>
          )}
        </main>

        <div id="paleo-minimap-mount" className="paleo-minimap-mount">
          <PaleoMinimap focal={focal} state={state} onOpenPopover={openMapPopover} />
        </div>

        <PaleoMapPopover
          focal={focal}
          state={state}
          onFetchPbdb={() => {
            void handleFetchPbdbLocalities();
          }}
          onFetchGplates={() => {
            void handleFetchGplates();
          }}
          onClosePopover={closeMapPopover}
          onSelectLocality={(loc) => {
            closeMapPopover();
            const targetId =
              (loc.cladeId && CANONICAL_CLADES[loc.cladeId] ? loc.cladeId : null) ??
              resolveCladeIdFromParam(loc.taxonName);
            if (targetId) {
              selectClade(targetId, { syncPeriod: true });
            } else {
              void fetchAndGraftPbdbTaxon(loc.taxonName).then((grafted) => {
                if (grafted) {
                  selectClade(grafted.id, { syncPeriod: true });
                }
              });
            }
          }}
        />
      </div>

      <footer className="timeline-bar">
        <div
          id="timeline-header-row"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.8rem',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <strong>⏳ Earth Timeline:</strong>
            <span style={{ color: 'var(--accent-cyan)', fontWeight: 700 }}>
              {state.scrubbedAgeMa} Ma
            </span>
            <select
              id="select-period-filter"
              className="select-pill"
              aria-label="Geological Period Filter"
              style={{ width: 'auto' }}
              value={state.periodFilter}
              onChange={(e) => {
                const nextPeriod = e.target.value as GeologicalPeriodFilter;
                if (nextPeriod !== 'all') {
                  const [maxAge, minAge] = PERIOD_BOUNDS[nextPeriod];
                  if (getCladeGeologicalPeriod(focal) !== nextPeriod) {
                    const firstPresetInPeriod = Object.values(CANONICAL_CLADES).find(
                      (c) =>
                        Boolean(c.presetLabel) && getCladeGeologicalPeriod(c) === nextPeriod,
                    );
                    if (firstPresetInPeriod) {
                      selectClade(firstPresetInPeriod.id, { syncPeriod: true });
                      return;
                    }
                  }
                  const midpointAge = Number(((maxAge + minAge) / 2).toFixed(1));
                  setState((prev) => ({
                    ...prev,
                    periodFilter: nextPeriod,
                    scrubbedAgeMa: midpointAge,
                  }));
                } else {
                  setState((prev) => ({ ...prev, periodFilter: 'all' }));
                }
              }}
            >
              <option value="all">🌍 All Earth History (4,200–0 Ma)</option>
              <option value="Precambrian">Precambrian (4,200–541 Ma)</option>
              <option value="Cambrian">Cambrian (541–485 Ma)</option>
              <option value="Ordovician-Silurian">Ordovician–Silurian (485–419 Ma)</option>
              <option value="Devonian">Devonian (419–359 Ma)</option>
              <option value="Carboniferous">Carboniferous (359–299 Ma)</option>
              <option value="Permian">Permian (299–252 Ma)</option>
              <option value="Triassic">Triassic (252–201 Ma)</option>
              <option value="Jurassic">Jurassic (201–145 Ma)</option>
              <option value="Cretaceous">Cretaceous (145–66 Ma)</option>
              <option value="Paleogene-Neogene">Paleogene–Neogene (66–2.6 Ma)</option>
              <option value="Quaternary-Modern">Quaternary &amp; Modern (2.6–0 Ma)</option>
            </select>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
              ({activeTimeMatches.length} active at {state.scrubbedAgeMa} Ma)
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                marginLeft: '0.25rem',
                fontSize: '0.7rem',
              }}
            >
              <span
                className="badge badge-emerald"
                title="Images appear in full color when the taxon existed during the selected period/time"
              >
                ● Color = Extant in Period
              </span>
              <span
                className="badge"
                style={{ color: '#94a3b8', borderColor: 'rgba(148,163,184,0.4)' }}
                title="Images appear grayscale when the taxon had not yet evolved at this period/time"
              >
                ⏳ Gray = Not Yet Evolved
              </span>
              <span
                className="badge badge-crimson"
                title="Images appear crimson red when the taxon was already extinct by this period/time"
              >
                † Red = Extinct by Period
              </span>
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
            {AGE_PRESETS.map((preset) => (
              <button
                key={preset.age}
                type="button"
                className={`crumb-chip ${preset.isActive(state.scrubbedAgeMa) ? 'active' : ''}`}
                data-age-preset={preset.age}
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    scrubbedAgeMa: preset.age,
                    periodFilter: ageMaToGeologicalPeriod(preset.age),
                  }))
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="timeline-slider-row">
          <span className="timeline-endpoint-label">⬅ 4,200 Ma (Origin of Life)</span>
          <input
            type="range"
            min="0"
            max="1000"
            value={ageMaToSlider(state.scrubbedAgeMa)}
            className="timeline-slider"
            id="timeline-scrubber"
            aria-label="Geological Time Horizon Scrubber (4,200 Ma Origin of Life on left to 0 Ma Modern Present on right)"
            onChange={(e) => {
              const nextAge = sliderToAgeMa(Number(e.target.value));
              setState((prev) => ({
                ...prev,
                scrubbedAgeMa: nextAge,
                periodFilter: ageMaToGeologicalPeriod(nextAge),
              }));
            }}
          />
          <span className="timeline-endpoint-label">0 Ma (Modern Present) ➡</span>
        </div>
      </footer>
    </div>
  );
}
