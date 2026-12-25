import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import type { DomainId, TaxonNode } from '../../domain/contracts.ts';
import {
  NON_ROOT_DOMAINS,
  getDomainMeta,
  getRankLabel,
  getRankLevel,
  getTaxonShortName,
  taxonomyDatabase,
} from '../../domain/taxonomyDatabase.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';
import { fetchWikimediaBatchThumbnails } from '../../services/thumbnailService.ts';

export interface SearchOverlaySheetProps {
  searchQuery: string;
  onSearchQueryChanged: (query: string) => void;
  typeaheadResults: readonly TaxonNode[];
  allSearchResults: readonly TaxonNode[];
  onlineSearchResults: readonly TaxonNode[];
  showAllResultsModal: boolean;
  onOpenShowAllResults: () => void;
  onDismissShowAllResults: () => void;
  isSearchingOnline: boolean;
  selectedDomainFilter: DomainId | null;
  filterExtinctOnly: boolean | null;
  filterBookmarkedOnly: boolean;
  bookmarkedCount: number;
  featuredTaxa: readonly TaxonNode[];
  selectedTaxonId: string;
  isAbsorbedTaxon?: (taxonId: string) => boolean;
  isNewlyDiscovered?: (taxonId: string) => boolean;
  onSelectDomainFilter: (domain: DomainId | null) => void;
  onSelectExtinctFilter: (extinctOnly: boolean | null) => void;
  onToggleBookmarkedFilter: () => void;
  onClearAllFilters: () => void;
  onSelectTaxon: (taxon: TaxonNode) => void;
  onDismiss: () => void;
}

type AllResultsFilter = 'all' | 'living' | 'extinct' | 'online';
type AllResultsSort = 'best-match' | 'rank' | 'alphabetical';

interface TypeaheadResultItemProps {
  taxon: TaxonNode;
  isAbsorbed: boolean;
  isNewInSession: boolean;
  onClick: () => void;
}

function TypeaheadResultItem({
  taxon,
  isAbsorbed,
  isNewInSession,
  onClick,
}: TypeaheadResultItemProps): ReactElement {
  const isOnlineId = taxon.id.startsWith('online-');
  const showCacheBadge = isOnlineId || isAbsorbed;
  const snippet = taxon.synapomorphy.trim() || taxon.description.trim();

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`search_result_${taxon.id}`}
      style={{
        width: '100%',
        minHeight: '48px',
        padding: '10px 14px',
        border: 'none',
        borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
        backgroundColor: 'var(--bio-surface, #ffffff)',
        textAlign: 'left',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
      }}
    >
      <span className="taxon-row-thumb">
        <SpeciesImage taxon={taxon} variant="thumb" />
      </span>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: '6px',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontWeight: 700,
              fontSize: '0.88rem',
              color: 'var(--bio-on-surface, #131d18)',
            }}
          >
            {taxon.scientificName}
          </span>
          {taxon.commonName && taxon.commonName.trim().length > 0 && (
            <span
              style={{
                fontSize: '0.78rem',
                fontStyle: 'italic',
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              ({taxon.commonName})
            </span>
          )}
        </div>

        {snippet && (
          <div
            style={{
              marginTop: '2px',
              fontSize: '0.72rem',
              color: 'var(--bio-on-surface-variant, #405349)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {snippet}
          </div>
        )}

        <div
          style={{
            marginTop: '4px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
          }}
        >
          <DomainBadge domain={taxon.domain} showLabel={false} />
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              color: 'var(--bio-primary, #10B981)',
            }}
          >
            {getRankLabel(taxon.rank)}
          </span>
          <ExtinctionBadge
            isExtinct={taxon.isExtinct}
            extinctionTime={taxon.extinctionTime}
            compact={false}
          />
          {showCacheBadge && (
            <span
              style={{
                marginLeft: 'auto',
                borderRadius: '6px',
                padding: '2px 6px',
                fontSize: '0.66rem',
                fontWeight: 800,
                backgroundColor: isNewInSession
                  ? 'rgba(16, 185, 129, 0.16)'
                  : 'var(--bio-surface-variant, #e8f1ec)',
                color: isNewInSession
                  ? 'var(--bio-extant, #047857)'
                  : 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              {isNewInSession ? '🌐 Absorbed (New)' : '💾 Cached'}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

interface AllSearchResultsDialogProps {
  query: string;
  allResults: readonly TaxonNode[];
  onlineResults: readonly TaxonNode[];
  isSearchingOnline: boolean;
  checkAbsorbed: (id: string) => boolean;
  checkNew: (id: string) => boolean;
  onDismiss: () => void;
  onSelectTaxon: (taxon: TaxonNode) => void;
}

function AllSearchResultsDialog({
  query,
  allResults,
  onlineResults,
  isSearchingOnline,
  checkAbsorbed,
  checkNew,
  onDismiss,
  onSelectTaxon,
}: AllSearchResultsDialogProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<AllResultsFilter>('all');
  const [selectedSort, setSelectedSort] = useState<AllResultsSort>('best-match');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === 'function' && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore in SSR/unsupported DOM
      }
    }
    return () => {
      if (dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      }
    };
  }, []);

  const onlineSciNames = new Set(
    onlineResults.map((t) => t.scientificName.trim().toLowerCase()),
  );
  const onlineAndCached = allResults.filter(
    (t) =>
      t.id.startsWith('online-') ||
      checkAbsorbed(t.id) ||
      onlineSciNames.has(t.scientificName.trim().toLowerCase()),
  );
  const livingCount = allResults.filter((t) => !t.isExtinct).length;
  const extinctCount = allResults.filter((t) => t.isExtinct).length;

  const filtered =
    selectedFilter === 'all'
      ? allResults
      : selectedFilter === 'living'
        ? allResults.filter((t) => !t.isExtinct)
        : selectedFilter === 'extinct'
          ? allResults.filter((t) => t.isExtinct)
          : onlineAndCached;

  const sorted: readonly TaxonNode[] =
    selectedSort === 'best-match'
      ? taxonomyDatabase.rankAndSortResults(query, filtered)
      : selectedSort === 'rank'
        ? [...filtered].sort((a, b) => {
            const rankDiff = getRankLevel(a.rank) - getRankLevel(b.rank);
            if (rankDiff !== 0) return rankDiff;
            const extDiff = (!a.isExtinct ? 0 : 1) - (!b.isExtinct ? 0 : 1);
            if (extDiff !== 0) return extDiff;
            return a.scientificName.localeCompare(b.scientificName);
          })
        : [...filtered].sort((a, b) =>
            a.scientificName.localeCompare(b.scientificName),
          );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      data-testid="all_search_results_dialog"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{
        padding: 0,
        border: '1px solid var(--bio-outline, #c4d5cc)',
        borderRadius: '20px',
        backgroundColor: 'var(--bio-surface, #ffffff)',
        color: 'var(--bio-on-surface, #131d18)',
        width: 'min(95vw, 760px)',
        maxHeight: '88dvh',
        overflow: 'hidden',
        margin: 'auto',
      }}
    >
      <div
        className="modal-surface"
        style={{ display: 'flex', flexDirection: 'column', maxHeight: '88dvh' }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 18px',
            borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
            backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
          }}
        >
          <div>
            <h2
              id={headingId}
              style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}
            >
              All Results for &ldquo;{query}&rdquo;
            </h2>
            <div
              style={{
                fontSize: '0.76rem',
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              {isSearchingOnline
                ? `${sorted.length} matches shown • Syncing online registries...`
                : `${sorted.length} matches • Seed + Absorbed Cache + Online Registries`}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close all results"
            data-testid="close_all_results_dialog"
            style={{
              minWidth: '48px',
              minHeight: '48px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor: 'var(--bio-surface, #ffffff)',
              color: 'var(--bio-on-surface, #131d18)',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </header>

        <div
          style={{
            padding: '10px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {(
              [
                { id: 'all', label: `All (${allResults.length})` },
                { id: 'living', label: `Living / Extant (${livingCount})` },
                { id: 'extinct', label: `Extinct (${extinctCount})` },
                {
                  id: 'online',
                  label: `Online / Cached (${onlineAndCached.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={selectedFilter === tab.id}
                onClick={() => setSelectedFilter(tab.id)}
                style={{
                  minHeight: '48px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor:
                    selectedFilter === tab.id
                      ? 'var(--bio-primary, #047857)'
                      : 'var(--bio-surface, #ffffff)',
                  color:
                    selectedFilter === tab.id
                      ? 'var(--bio-on-primary, #ffffff)'
                      : 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              Order:
            </span>
            {(
              [
                { id: 'best-match', label: 'Best Match (Living First)' },
                { id: 'rank', label: 'Taxonomic Rank' },
                { id: 'alphabetical', label: 'Scientific Name (A–Z)' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                aria-pressed={selectedSort === mode.id}
                onClick={() => setSelectedSort(mode.id)}
                style={{
                  minHeight: '48px',
                  padding: '0 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor:
                    selectedSort === mode.id
                      ? 'var(--bio-surface-variant, #e8f1ec)'
                      : 'var(--bio-surface, #ffffff)',
                  color: 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  fontSize: '0.74rem',
                  cursor: 'pointer',
                }}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {sorted.map((taxon) => (
            <TypeaheadResultItem
              key={taxon.id}
              taxon={taxon}
              isAbsorbed={checkAbsorbed(taxon.id)}
              isNewInSession={checkNew(taxon.id)}
              onClick={() => onSelectTaxon(taxon)}
            />
          ))}
        </div>
      </div>
    </dialog>
  );
}

export function SearchOverlaySheet({
  searchQuery,
  onSearchQueryChanged,
  typeaheadResults,
  allSearchResults,
  onlineSearchResults,
  showAllResultsModal,
  onOpenShowAllResults,
  onDismissShowAllResults,
  isSearchingOnline,
  selectedDomainFilter,
  filterExtinctOnly,
  filterBookmarkedOnly,
  bookmarkedCount,
  featuredTaxa,
  selectedTaxonId,
  isAbsorbedTaxon,
  isNewlyDiscovered,
  onSelectDomainFilter,
  onSelectExtinctFilter,
  onToggleBookmarkedFilter,
  onClearAllFilters,
  onSelectTaxon,
  onDismiss,
}: SearchOverlaySheetProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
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
      if (pressedOutside && isOutside(e)) {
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
  }, [onDismiss]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const uncached = featuredTaxa
      .filter((t) => !t.imageUrl && !t.media?.imageUrl)
      .slice(0, 50);
    if (uncached.length === 0) return;
    const controller = new AbortController();
    void fetchWikimediaBatchThumbnails(uncached, 500, controller.signal);
    return () => controller.abort();
  }, [featuredTaxa]);

  const checkAbsorbed =
    isAbsorbedTaxon ?? ((id: string) => taxonomyDatabase.isAbsorbedTaxon(id));
  const checkNew =
    isNewlyDiscovered ??
    ((id: string) => taxonomyDatabase.isNewlyDiscoveredInSession(id));

  const hasActiveFilters =
    selectedDomainFilter !== null ||
    filterExtinctOnly !== null ||
    filterBookmarkedOnly;

  const totalResultCount = Math.max(
    allSearchResults.length,
    typeaheadResults.length,
  );

  return (
    <dialog
      ref={dialogRef}
      className="pwa-dialog-sheet"
      aria-labelledby={headingId}
      data-testid="search_overlay_sheet"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{
        padding: 0,
        border: '1px solid var(--bio-outline, #c4d5cc)',
        borderRadius: '22px',
        backgroundColor: 'var(--bio-bg, #f7faf8)',
        color: 'var(--bio-on-surface, #131d18)',
        width: 'min(96vw, 840px)',
        maxHeight: '92dvh',
        overflow: 'hidden',
        margin: 'auto',
      }}
    >
      <div
        className="modal-surface"
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '92dvh',
        }}
      >
        {/* Header */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 18px',
            backgroundColor: 'var(--bio-surface, #ffffff)',
            borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
          }}
        >
          <div>
            <h1
              id={headingId}
              style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}
            >
              🔍 Search &amp; Filter the Tree of Life
            </h1>
            <p
              style={{
                margin: '2px 0 0',
                fontSize: '0.78rem',
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              Search any species, clade, or filter featured evolutionary milestones
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close search overlay"
            data-testid="close_search_overlay_button"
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
        </header>

        {/* Mounted Search Input & Typeahead Dropdown */}
        <div
          style={{
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => onSearchQueryChanged(e.target.value)}
              placeholder="Search any species, clade, or fossil..."
              aria-label="Search species or clade"
              data-testid="clade_search_input"
              style={{
                flex: 1,
                minHeight: '48px',
                padding: '0 16px',
                borderRadius: '999px',
                border: '1.5px solid var(--bio-primary, #10B981)',
                backgroundColor: 'var(--bio-surface, #ffffff)',
                color: 'var(--bio-on-surface, #131d18)',
                fontSize: '0.9rem',
              }}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchQueryChanged('')}
                aria-label="Clear search"
                data-testid="clear_search_button"
                style={{
                  minWidth: '48px',
                  minHeight: '48px',
                  borderRadius: '12px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  color: 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Clear
              </button>
            )}
          </div>

          {searchQuery.trim().length > 0 && typeaheadResults.length > 0 && (
            <div
              style={{
                borderRadius: '16px',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                backgroundColor: 'var(--bio-surface, #ffffff)',
                overflow: 'hidden',
                boxShadow: '0 10px 26px rgba(0, 0, 0, 0.12)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '8px 14px',
                  backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                  fontSize: '0.74rem',
                  color: 'var(--bio-on-surface-variant, #405349)',
                }}
              >
                <span>
                  {isSearchingOnline
                    ? '🌐 Showing cached results first • Checking registries...'
                    : `Top ${typeaheadResults.length} of ${totalResultCount} • Ranked by Living & Relevance`}
                </span>
                <button
                  type="button"
                  onClick={onOpenShowAllResults}
                  data-testid="show_all_header_link"
                  style={{
                    minHeight: '48px',
                    background: 'none',
                    border: 'none',
                    color: 'var(--bio-primary, #10B981)',
                    fontWeight: 800,
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    padding: '0 8px',
                  }}
                >
                  Show all ({totalResultCount})
                </button>
              </div>

              <div style={{ maxHeight: '308px', overflowY: 'auto', paddingBottom: '4px' }}>
                {typeaheadResults.slice(0, 10).map((taxon) => (
                  <TypeaheadResultItem
                    key={taxon.id}
                    taxon={taxon}
                    isAbsorbed={checkAbsorbed(taxon.id)}
                    isNewInSession={checkNew(taxon.id)}
                    onClick={() => {
                      onSelectTaxon(taxon);
                      onSearchQueryChanged('');
                      onDismiss();
                    }}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={onOpenShowAllResults}
                data-testid="show_all_results_button"
                style={{
                  width: '100%',
                  minHeight: '48px',
                  border: 'none',
                  borderTop: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                  color: 'var(--bio-primary, #10B981)',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                ⇕ Show all {totalResultCount} results for &ldquo;{searchQuery}&rdquo;
              </button>
            </div>
          )}
        </div>

        {/* Filter Chips Row */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            overflowX: 'auto',
            padding: '4px 16px 10px',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            aria-pressed={!hasActiveFilters}
            onClick={onClearAllFilters}
            data-testid="filter_all"
            style={{
              minHeight: '48px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor: !hasActiveFilters
                ? 'var(--bio-primary, #047857)'
                : 'var(--bio-surface, #ffffff)',
              color: !hasActiveFilters
                ? 'var(--bio-on-primary, #ffffff)'
                : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.76rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            All Domains
          </button>

          <button
            type="button"
            aria-pressed={filterBookmarkedOnly}
            onClick={onToggleBookmarkedFilter}
            data-testid="filter_bookmarked_only"
            style={{
              minHeight: '48px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor: filterBookmarkedOnly
                ? 'var(--bio-primary, #047857)'
                : 'var(--bio-surface, #ffffff)',
              color: filterBookmarkedOnly
                ? 'var(--bio-on-primary, #ffffff)'
                : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.76rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            ★ Bookmarked ({bookmarkedCount})
          </button>

          {NON_ROOT_DOMAINS.map((domain) => {
            const meta = getDomainMeta(domain);
            const selected = selectedDomainFilter === domain;
            return (
              <button
                key={domain}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectDomainFilter(selected ? null : domain)}
                data-testid={`filter_domain_${domain}`}
                style={{
                  minHeight: '48px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: `1px solid ${
                    selected
                      ? 'var(--bio-primary, #047857)'
                      : 'var(--bio-outline, #c4d5cc)'
                  }`,
                  backgroundColor: selected
                    ? 'var(--bio-primary-container, #d1fae5)'
                    : 'var(--bio-surface, #ffffff)',
                  color: selected
                    ? 'var(--bio-on-primary-container, #064e3b)'
                    : 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  fontSize: '0.76rem',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                }}
              >
                {meta.displayName}
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={filterExtinctOnly === true}
            onClick={() =>
              onSelectExtinctFilter(filterExtinctOnly === true ? null : true)
            }
            data-testid="filter_extinct_only"
            style={{
              minHeight: '48px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                filterExtinctOnly === true
                  ? 'var(--extinct-bg, #ffe4e6)'
                  : 'var(--bio-surface, #ffffff)',
              color:
                filterExtinctOnly === true
                  ? 'var(--extinct-text, #be123c)'
                  : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.76rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            ⏳ Extinct Fossils
          </button>

          <button
            type="button"
            aria-pressed={filterExtinctOnly === false}
            onClick={() =>
              onSelectExtinctFilter(filterExtinctOnly === false ? null : false)
            }
            data-testid="filter_living_only"
            style={{
              minHeight: '48px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                filterExtinctOnly === false
                  ? 'var(--extant-bg, #d1fae5)'
                  : 'var(--bio-surface, #ffffff)',
              color:
                filterExtinctOnly === false
                  ? 'var(--extant-text, #047857)'
                  : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.76rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            🌿 Living (Extant)
          </button>
        </div>

        {/* Section Title + 2-Col Featured Grid */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0 16px 16px',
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
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: '0.84rem',
                fontWeight: 800,
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              {filterBookmarkedOnly
                ? `Bookmarked Clades & Species (${featuredTaxa.length})`
                : hasActiveFilters
                  ? `Filtered Taxa (${featuredTaxa.length})`
                  : `Featured Clades & Organisms (${featuredTaxa.length})`}
            </h2>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearAllFilters}
                style={{
                  minHeight: '48px',
                  background: 'none',
                  border: 'none',
                  color: 'var(--bio-primary, #10B981)',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                Reset Filters
              </button>
            )}
          </div>

          {featuredTaxa.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                borderRadius: '16px',
                backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              }}
            >
              <p style={{ margin: 0, fontWeight: 700 }}>
                No matching clades for current filters
              </p>
              <button
                type="button"
                onClick={onClearAllFilters}
                style={{
                  marginTop: '10px',
                  minHeight: '48px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  color: 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Show All Featured Taxa
              </button>
            </div>
          ) : (
            <div className="taxon-tile-grid search-featured-grid">
              {featuredTaxa.map((taxon) => {
                const isSelected = taxon.id === selectedTaxonId;
                const domainMeta = getDomainMeta(taxon.domain);
                const traitSnippet =
                  taxon.synapomorphy.trim() || taxon.description.trim();
                const eraText =
                  taxon.temporalRange.trim() || taxon.geologicalPeriod.trim();
                return (
                  <button
                    key={taxon.id}
                    type="button"
                    onClick={() => {
                      onSelectTaxon(taxon);
                      onDismiss();
                    }}
                    data-testid={`featured_card_${taxon.id}`}
                    className="taxon-rich-card"
                    style={{
                      borderColor: isSelected
                        ? domainMeta.themeColor
                        : 'var(--bio-outline, #c4d5cc)',
                      boxShadow: isSelected
                        ? `0 0 0 2px ${domainMeta.themeColor}44`
                        : undefined,
                    }}
                  >
                    <div className="taxon-card-media">
                      <SpeciesImage taxon={taxon} variant="card" />
                      <div className="taxon-card-scrim" aria-hidden="true" />
                      <div
                        style={{
                          position: 'absolute',
                          top: '6px',
                          left: '6px',
                          right: '6px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <DomainBadge domain={taxon.domain} showLabel={false} />
                        <span className="card-rank-tag">
                          {getRankLabel(taxon.rank).toUpperCase()}
                        </span>
                      </div>
                    </div>

                    <div className="taxon-rich-card-body">
                      <div
                        style={{
                          fontSize: '0.88rem',
                          fontWeight: 800,
                          lineHeight: 1.25,
                          color: 'var(--bio-on-surface, #131d18)',
                        }}
                      >
                        {getTaxonShortName(taxon)}
                      </div>
                      <div
                        style={{
                          fontSize: '0.72rem',
                          fontStyle: 'italic',
                          color: 'var(--bio-on-surface-variant, #405349)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {taxon.scientificName}
                      </div>
                      {traitSnippet && (
                        <div className="taxon-card-trait">{traitSnippet}</div>
                      )}
                      <div
                        className="taxon-card-era"
                        style={{ color: domainMeta.themeColor }}
                      >
                        <ExtinctionBadge
                          isExtinct={taxon.isExtinct}
                          extinctionTime={taxon.extinctionTime}
                          compact={true}
                        />
                        {eraText && <span>{eraText}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {showAllResultsModal && (
        <AllSearchResultsDialog
          query={searchQuery}
          allResults={allSearchResults}
          onlineResults={onlineSearchResults}
          isSearchingOnline={isSearchingOnline}
          checkAbsorbed={checkAbsorbed}
          checkNew={checkNew}
          onDismiss={onDismissShowAllResults}
          onSelectTaxon={(taxon) => {
            onSelectTaxon(taxon);
            onSearchQueryChanged('');
            onDismissShowAllResults();
            onDismiss();
          }}
        />
      )}
    </dialog>
  );
}
