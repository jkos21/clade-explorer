import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import { getCladeGeologicalPeriod } from '../domain/geochronology.ts';
import { matchesSearchQuery } from '../domain/phylogeny.ts';
import type { CladeNode, ExplorerState } from '../types/lineage.ts';

const PRESET_CATEGORIES: NonNullable<CladeNode['presetCategory']>[] = [
  'Origin & Precambrian',
  'Early Paleozoic (Cambrian–Devonian)',
  'Carboniferous & Permian',
  'Triassic Period',
  'Jurassic Period',
  'Cretaceous Period',
  'Cenozoic & Modern Extant',
];

export interface OmniSearchInlineActionsProps {
  state: ExplorerState;
  onClearSearch: () => void;
  onLiveLookup: () => void;
  onTogglePopoverFallback: () => void;
}

export function OmniSearchInlineActions({
  state,
  onClearSearch,
  onLiveLookup,
  onTogglePopoverFallback,
}: OmniSearchInlineActionsProps) {
  const allPresets = Object.values(CANONICAL_CLADES).filter((c) => Boolean(c.presetLabel));
  const matchingPeriodPresets =
    state.periodFilter === 'all'
      ? allPresets
      : allPresets.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter);
  const hasQuery = state.nameQuery.trim().length > 0;

  return (
    <>
      {hasQuery && (
        <>
          <button
            type="button"
            className="action-pill"
            id="btn-clear-search"
            title="Clear search text"
            onClick={(e) => {
              e.stopPropagation();
              onClearSearch();
            }}
          >
            ✕
          </button>
          <button
            type="button"
            className="action-pill"
            id="btn-live-pbdb-search"
            title="Query Paleobiology Database + GBIF for this taxon"
            onClick={onLiveLookup}
          >
            🌐 Live Lookup
          </button>
        </>
      )}
      <button
        type="button"
        id="btn-landmarks-popover"
        className="landmarks-trigger-btn"
        popoverTarget="landmarks-popover"
        title={`Browse ${allPresets.length} curated evolutionary landmarks across Earth history`}
        onClick={(e) => {
          if (typeof HTMLElement !== 'undefined' && !('popover' in HTMLElement.prototype)) {
            e.stopPropagation();
            onTogglePopoverFallback();
          }
        }}
      >
        <span>⭐ Landmarks</span>
        <span className="landmarks-trigger-badge">
          {state.periodFilter === 'all'
            ? `${allPresets.length}`
            : `${matchingPeriodPresets.length}/${allPresets.length} ${state.periodFilter}`}{' '}
          ▾
        </span>
      </button>
    </>
  );
}

export interface LandmarksPopoverProps {
  focal: CladeNode;
  state: ExplorerState;
  onSelectLandmark: (cladeId: string) => void;
  onLiveLookup: () => void;
  onShowAllPeriods: () => void;
  onClosePopover: () => void;
}

export function LandmarksPopoverContent({
  focal,
  state,
  onSelectLandmark,
  onLiveLookup,
  onShowAllPeriods,
  onClosePopover,
}: LandmarksPopoverProps) {
  const allPresets = Object.values(CANONICAL_CLADES).filter((c) => Boolean(c.presetLabel));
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

  return (
    <>
      <div className="landmarks-popover-header">
        <div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-main)' }}>
            {queryTrimmed.length > 0
              ? `🔍 Search Results for "${queryTrimmed}" (${searchMatches.length} local matches)`
              : `⭐ Key Evolutionary Landmarks Across Earth History (${allPresets.length})`}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.18rem' }}>
            {queryTrimmed.length > 0 ? (
              'Click any lineage below, or press Enter / click Live Lookup to query Paleobiology Database + GBIF.'
            ) : state.periodFilter === 'all' ? (
              'All geological periods are active. Pick any landmark to focus its lineage and jump the timeline horizon.'
            ) : (
              <>
                Highlighting{' '}
                <strong style={{ color: 'var(--accent-cyan)' }}>
                  {matchingPeriodPresets.length} landmarks
                </strong>{' '}
                in <strong style={{ color: 'var(--accent-amber)' }}>{state.periodFilter}</strong>.
                Dimmed entries belong to other periods &mdash; click any to jump there and switch
                the period filter.
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          {queryTrimmed.length > 0 ? (
            <button
              type="button"
              className="action-pill"
              data-trigger-live-lookup="true"
              onClick={onLiveLookup}
            >
              🌐 Live PBDB / GBIF Lookup
            </button>
          ) : state.periodFilter !== 'all' ? (
            <button
              type="button"
              className="action-pill"
              id="btn-popover-all-periods"
              onClick={onShowAllPeriods}
            >
              🌍 Show All Periods
            </button>
          ) : null}
          <button
            type="button"
            className="action-pill"
            id="btn-close-landmarks-popover"
            onClick={onClosePopover}
          >
            ✕ Close
          </button>
        </div>
      </div>

      {queryTrimmed.length > 0 && (
        <div className="popover-search-results">
          {searchMatches.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '0.35rem 0' }}>
              No local canonical lineage matches &quot;<strong>{queryTrimmed}</strong>&quot;. Click{' '}
              <strong>🌐 Live PBDB / GBIF Lookup</strong> or press <strong>Enter</strong> to fetch
              it live!
            </div>
          ) : (
            searchMatches.map((m) => (
              <div
                key={m.id}
                className="search-option"
                data-pick-search={m.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLandmark(m.id);
                }}
              >
                <span>
                  <strong>
                    <em>{m.scientificName}</em>
                  </strong>{' '}
                  &mdash; {m.commonName}
                </span>
                <span className="badge">
                  {m.rank} &bull; {m.stratigraphy.earlyAgeMa}–{m.stratigraphy.lateAgeMa} Ma (
                  {getCladeGeologicalPeriod(m)})
                </span>
              </div>
            ))
          )}
        </div>
      )}

      <div className="landmarks-era-grid">
        {PRESET_CATEGORIES.map((cat) => {
          const items = allPresets
            .filter((p) => p.presetCategory === cat)
            .filter((p) => !queryTrimmed || matchesSearchQuery(p, queryTrimmed));
          if (queryTrimmed && items.length === 0) return null;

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

          return (
            <div key={cat} className={`landmark-era-group ${groupStateClass}`}>
              <div className="landmark-era-title">
                <span>{cat}</span>
                <span className="badge">
                  {state.periodFilter === 'all'
                    ? `${items.length}`
                    : `${activeCountInGroup}/${items.length}`}
                </span>
              </div>
              <div className="landmark-chip-list">
                {items.map((p) => {
                  const itemPeriod = getCladeGeologicalPeriod(p);
                  const isRelevant =
                    state.periodFilter === 'all' || itemPeriod === state.periodFilter;
                  const isSelected = p.id === focal.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`landmark-chip ${isSelected ? 'active' : ''} ${
                        isRelevant ? 'in-period' : 'out-of-period'
                      }`}
                      data-select-landmark={p.id}
                      title={`${p.commonName} (${p.stratigraphy.period}: ${p.stratigraphy.earlyAgeMa}–${p.stratigraphy.lateAgeMa} Ma)${
                        !isRelevant
                          ? ` — Click to switch Geological Period to ${itemPeriod}`
                          : ''
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLandmark(p.id);
                      }}
                    >
                      <span>{p.presetLabel}</span>
                      {!isRelevant ? (
                        <span className="landmark-period-jump-hint">&rarr; {itemPeriod}</span>
                      ) : isSelected ? (
                        <span className="badge">Active</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
