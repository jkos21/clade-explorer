import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import { getCladeGeologicalPeriod } from '../domain/geochronology.ts';
import { matchesSearchQuery } from '../domain/phylogeny.ts';
import type { CladeNode, ExplorerState } from '../types/lineage.ts';

export function renderLandmarksPopoverInner(focal: CladeNode, state: ExplorerState): string {
  const allPresets = Object.values(CANONICAL_CLADES).filter((c) => Boolean(c.presetLabel));
  const presetCategories: NonNullable<CladeNode['presetCategory']>[] = [
    'Origin & Precambrian',
    'Early Paleozoic (Cambrian–Devonian)',
    'Carboniferous & Permian',
    'Triassic Period',
    'Jurassic Period',
    'Cretaceous Period',
    'Cenozoic & Modern Extant',
  ];

  const matchingPeriodPresets =
    state.periodFilter === 'all'
      ? allPresets
      : allPresets.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter);

  const queryTrimmed = state.nameQuery.trim();
  const searchMatches =
    queryTrimmed.length > 0
      ? Object.values(CANONICAL_CLADES)
          .filter((n) => matchesSearchQuery(n, queryTrimmed))
          .slice(0, 12)
      : [];

  return `
    <div class="landmarks-popover-header">
      <div>
        <div style="font-size:0.9rem;font-weight:700;color:var(--text-main);">
          ${
            queryTrimmed.length > 0
              ? `🔍 Search Results for "${queryTrimmed}" (${searchMatches.length} local matches)`
              : `⭐ Key Evolutionary Landmarks Across Earth History (${allPresets.length})`
          }
        </div>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.18rem;">
          ${
            queryTrimmed.length > 0
              ? 'Click any lineage below, or press Enter / click Live Lookup to query Paleobiology Database + GBIF.'
              : state.periodFilter === 'all'
                ? 'All geological periods are active. Pick any landmark to focus its lineage and jump the timeline horizon.'
                : `Highlighting <strong style="color:var(--accent-cyan);">${matchingPeriodPresets.length} landmarks</strong> in <strong style="color:var(--accent-amber);">${state.periodFilter}</strong>. Dimmed entries belong to other periods &mdash; click any to jump there and switch the period filter.`
          }
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:0.4rem;">
        ${
          queryTrimmed.length > 0
            ? `<button type="button" class="action-pill" data-trigger-live-lookup="true">🌐 Live PBDB / GBIF Lookup</button>`
            : state.periodFilter !== 'all'
              ? `<button type="button" class="action-pill" id="btn-popover-all-periods">🌍 Show All Periods</button>`
              : ''
        }
        <button type="button" class="action-pill" id="btn-close-landmarks-popover">✕ Close</button>
      </div>
    </div>

    ${
      queryTrimmed.length > 0
        ? `
          <div class="popover-search-results">
            ${
              searchMatches.length === 0
                ? `<div style="font-size:0.8rem;color:var(--text-muted);padding:0.35rem 0;">
                    No local canonical lineage matches "<strong>${queryTrimmed}</strong>". Click <strong>🌐 Live PBDB / GBIF Lookup</strong> or press <strong>Enter</strong> to fetch it live!
                   </div>`
                : searchMatches
                    .map(
                      (m) => `
                        <div class="search-option" data-pick-search="${m.id}">
                          <span><strong><em>${m.scientificName}</em></strong> &mdash; ${m.commonName}</span>
                          <span class="badge">${m.rank} &bull; ${m.stratigraphy.earlyAgeMa}–${m.stratigraphy.lateAgeMa} Ma (${getCladeGeologicalPeriod(m)})</span>
                        </div>
                      `,
                    )
                    .join('')
            }
          </div>
        `
        : ''
    }

    <div class="landmarks-era-grid">
      ${presetCategories
        .map((cat) => {
          const items = allPresets
            .filter((p) => p.presetCategory === cat)
            .filter((p) => !queryTrimmed || matchesSearchQuery(p, queryTrimmed));
          if (queryTrimmed && items.length === 0) return '';

          const activeCountInGroup =
            state.periodFilter === 'all'
              ? items.length
              : items.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter).length;
          const groupStateClass =
            state.periodFilter === 'all'
              ? ''
              : activeCountInGroup > 0
                ? 'era-active'
                : 'era-dimmed';

          return `
            <div class="landmark-era-group ${groupStateClass}">
              <div class="landmark-era-title">
                <span>${cat}</span>
                <span class="badge">${
                  state.periodFilter === 'all'
                    ? `${items.length}`
                    : `${activeCountInGroup}/${items.length}`
                }</span>
              </div>
              <div class="landmark-chip-list">
                ${items
                  .map((p) => {
                    const itemPeriod = getCladeGeologicalPeriod(p);
                    const isRelevant =
                      state.periodFilter === 'all' || itemPeriod === state.periodFilter;
                    const isSelected = p.id === focal.id;
                    return `
                      <button
                        type="button"
                        class="landmark-chip ${isSelected ? 'active' : ''} ${
                          isRelevant ? 'in-period' : 'out-of-period'
                        }"
                        data-select-landmark="${p.id}"
                        title="${p.commonName} (${p.stratigraphy.period}: ${p.stratigraphy.earlyAgeMa}–${p.stratigraphy.lateAgeMa} Ma)${
                          !isRelevant ? ` — Click to switch Geological Period to ${itemPeriod}` : ''
                        }"
                      >
                        <span>${p.presetLabel}</span>
                        ${
                          !isRelevant
                            ? `<span class="landmark-period-jump-hint">&rarr; ${itemPeriod}</span>`
                            : isSelected
                              ? `<span class="badge">Active</span>`
                              : ''
                        }
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderOmniSearchInlineActions(state: ExplorerState): string {
  const allPresets = Object.values(CANONICAL_CLADES).filter((c) => Boolean(c.presetLabel));
  const matchingPeriodPresets =
    state.periodFilter === 'all'
      ? allPresets
      : allPresets.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter);
  const hasQuery = state.nameQuery.trim().length > 0;

  return `
    ${
      hasQuery
        ? `
          <button type="button" class="action-pill" id="btn-clear-search" title="Clear search text">✕</button>
          <button type="button" class="action-pill" id="btn-live-pbdb-search" title="Query Paleobiology Database + GBIF for this taxon">
            🌐 Live Lookup
          </button>
        `
        : ''
    }
    <button
      type="button"
      id="btn-landmarks-popover"
      class="landmarks-trigger-btn"
      popovertarget="landmarks-popover"
      title="Browse ${allPresets.length} curated evolutionary landmarks across Earth history"
    >
      <span>⭐ Landmarks</span>
      <span class="landmarks-trigger-badge">${
        state.periodFilter === 'all'
          ? `${allPresets.length}`
          : `${matchingPeriodPresets.length}/${allPresets.length} ${state.periodFilter}`
      } ▾</span>
    </button>
  `;
}
