import { useEffect, useState, type ReactElement } from 'react';
import { resolveLegacyTaxonId } from '../../data/seedTaxa/index.ts';
import type {
  DomainId,
  EvolutionaryLeap,
  FieldGuideCollectionTab,
  TaxonNode,
} from '../../domain/contracts.ts';
import { getCladeGeologicalPeriod } from '../../domain/geochronology.ts';
import type { FieldGuideViewLens } from '../../domain/routeContracts.ts';
import {
  NON_ROOT_DOMAINS,
  getDomainMeta,
  getRankLabel,
  getRankLevel,
  getTaxonShortName,
  taxonomyDatabase,
} from '../../domain/taxonomyDatabase.ts';
import { toCladeTemporalShape } from '../../domain/urlState.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';
import { fetchWikimediaBatchThumbnails } from '../../services/thumbnailService.ts';

export interface FieldGuideScreenProps {
  discoveredIds: ReadonlySet<string>;
  bookmarkedIds: ReadonlySet<string>;
  leaps: readonly EvolutionaryLeap[];
  allTaxa?: readonly TaxonNode[];
  activeTab?: FieldGuideCollectionTab;
  activeDomain?: DomainId | null;
  activeLens?: FieldGuideViewLens;
  onTabChange?: (tab: FieldGuideCollectionTab) => void;
  onDomainChange?: (domain: DomainId | null) => void;
  onLensChange?: (lens: FieldGuideViewLens) => void;
  onSelectTaxon: (taxon: TaxonNode) => void;
  onSelectRandomUndiscovered: () => void;
}

interface RankMatrixBucket {
  readonly id: string;
  readonly label: string;
  readonly minLevel: number;
  readonly maxLevel: number;
}

const RANK_MATRIX_BUCKETS: readonly RankMatrixBucket[] = [
  { id: 'root-kingdom', label: 'Root, Domain & Kingdom', minLevel: 0, maxLevel: 3 },
  { id: 'phylum-class', label: 'Phylum, Subphylum & Class', minLevel: 4, maxLevel: 6 },
  { id: 'clade-order', label: 'Major Clades & Orders', minLevel: 7, maxLevel: 9 },
  { id: 'family-subfamily', label: 'Superfamily, Family & Subfamily', minLevel: 10, maxLevel: 11 },
  { id: 'genus-species', label: 'Genus & Species/Subspecies', minLevel: 12, maxLevel: 14 },
];

export function FieldGuideScreen({
  discoveredIds,
  bookmarkedIds,
  leaps,
  allTaxa,
  activeTab,
  activeDomain,
  activeLens,
  onTabChange,
  onDomainChange,
  onLensChange,
  onSelectTaxon,
  onSelectRandomUndiscovered,
}: FieldGuideScreenProps): ReactElement {
  const [internalTab, setInternalTab] = useState<FieldGuideCollectionTab>('discovered');
  const [internalDomain, setInternalDomain] = useState<DomainId | null>(null);
  const [internalLens, setInternalLens] = useState<FieldGuideViewLens>('grid');

  const currentTab = activeTab ?? internalTab;
  const currentDomain = activeDomain !== undefined ? activeDomain : internalDomain;
  const currentLens = activeLens ?? internalLens;

  const taxaList = allTaxa ?? taxonomyDatabase.getAllTaxa();
  const taxaById = new Map<string, TaxonNode>(taxaList.map((t) => [t.id, t]));

  const discoveredTaxa = taxaList.filter((t) => discoveredIds.has(t.id));
  const bookmarkedTaxa = taxaList.filter((t) => bookmarkedIds.has(t.id));

  const milestoneSeen = new Set<string>();
  const milestoneTaxa: TaxonNode[] = [];
  for (const leap of leaps) {
    const resolvedId = resolveLegacyTaxonId(leap.cladeId);
    const node =
      taxaById.get(resolvedId) ?? taxonomyDatabase.getTaxonById(resolvedId);
    if (node && !milestoneSeen.has(node.id)) {
      milestoneSeen.add(node.id);
      milestoneTaxa.push(node);
    }
  }

  const baseCollection: readonly TaxonNode[] =
    currentTab === 'discovered'
      ? discoveredTaxa
      : currentTab === 'bookmarked'
        ? bookmarkedTaxa
        : currentTab === 'milestones'
          ? milestoneTaxa
          : taxaList;

  const displayedTaxa =
    currentDomain !== null
      ? baseCollection.filter((t) => t.domain === currentDomain)
      : baseCollection;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const uncached = displayedTaxa
      .filter((t) => !t.imageUrl && !t.media?.imageUrl)
      .slice(0, 50);
    if (uncached.length === 0) return;
    const controller = new AbortController();
    void fetchWikimediaBatchThumbnails(uncached, 500, controller.signal);
    return () => controller.abort();
  }, [displayedTaxa]);

  const totalCount = taxaList.length;
  const discoveredCount = discoveredTaxa.length;
  const overallRatio =
    totalCount === 0 ? 0 : Math.min(1, discoveredCount / totalCount);
  const overallPct = Math.round(overallRatio * 100);

  const selectTab = (next: FieldGuideCollectionTab): void => {
    if (activeTab === undefined) setInternalTab(next);
    onTabChange?.(next);
  };

  const selectDomain = (next: DomainId | null): void => {
    if (activeDomain === undefined) setInternalDomain(next);
    onDomainChange?.(next);
  };

  const selectLens = (next: FieldGuideViewLens): void => {
    if (activeLens === undefined) setInternalLens(next);
    onLensChange?.(next);
  };

  return (
    <section
      className="field-guide-screen"
      data-testid="field_guide_screen"
      aria-label="Biodiversity Field Guide"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        padding: '16px',
        maxWidth: '1220px',
        margin: '0 auto',
      }}
    >
      {/* 1. Mastery Header Card */}
      <article
        data-testid="field_guide_mastery_card"
        style={{
          backgroundColor: 'var(--bio-surface, #ffffff)',
          border: '1.5px solid var(--bio-primary, #10B981)',
          borderRadius: '20px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: '1.2rem',
                fontWeight: 800,
                color: 'var(--bio-on-surface, #131d18)',
              }}
            >
              📖 Biodiversity Field Guide
            </h1>
            <div
              style={{
                marginTop: '3px',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: 'var(--bio-primary, #10B981)',
              }}
            >
              {discoveredCount} of {totalCount} Clades &amp; Species Logged ({overallPct}%)
            </div>
          </div>

          <button
            type="button"
            onClick={onSelectRandomUndiscovered}
            data-testid="discover_new_clade_button"
            style={{
              minHeight: '48px',
              padding: '0 16px',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: 'var(--bio-primary, #047857)',
              color: 'var(--bio-on-primary, #ffffff)',
              fontWeight: 800,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Discover New Clade 🎲
          </button>
        </div>

        <div
          role="progressbar"
          aria-label="Overall field guide mastery"
          aria-valuenow={overallPct}
          aria-valuemin={0}
          aria-valuemax={100}
          style={{
            width: '100%',
            height: '8px',
            borderRadius: '999px',
            backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${overallPct}%`,
              height: '100%',
              backgroundColor: 'var(--bio-primary, #10B981)',
            }}
          />
        </div>
      </article>

      {/* 2. Domain Mastery Breakdown (6 non-ROOT domains; safe 0/0 for PROTIST) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              color: 'var(--bio-on-surface-variant, #405349)',
              letterSpacing: '0.05em',
            }}
          >
            DOMAIN MASTERY BREAKDOWN
          </span>
          {currentDomain !== null && (
            <button
              type="button"
              onClick={() => selectDomain(null)}
              style={{
                minHeight: '48px',
                background: 'none',
                border: 'none',
                color: 'var(--bio-primary, #10B981)',
                fontWeight: 700,
                fontSize: '0.78rem',
                cursor: 'pointer',
                padding: '0 8px',
              }}
            >
              Clear Domain Filter ({getDomainMeta(currentDomain).displayName})
            </button>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '10px',
          }}
        >
          {NON_ROOT_DOMAINS.map((domain) => {
            const meta = getDomainMeta(domain);
            const domainTotal = taxaList.filter((t) => t.domain === domain).length;
            const domainDiscovered = discoveredTaxa.filter(
              (t) => t.domain === domain,
            ).length;
            const domainRatio =
              domainTotal === 0
                ? 0
                : Math.min(1, domainDiscovered / domainTotal);
            const domainPct = Math.round(domainRatio * 100);
            const isFiltered = currentDomain === domain;

            return (
              <button
                key={domain}
                type="button"
                aria-pressed={isFiltered}
                onClick={() => selectDomain(isFiltered ? null : domain)}
                data-testid={`field_guide_domain_${domain}`}
                style={{
                  minHeight: '48px',
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '14px',
                  border: `${isFiltered ? '2px' : '1px'} solid ${
                    isFiltered ? meta.themeColor : `${meta.themeColor}55`
                  }`,
                  backgroundColor: isFiltered
                    ? `${meta.themeColor}22`
                    : 'var(--bio-surface, #ffffff)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '6px',
                    width: '100%',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      color: 'var(--bio-on-surface, #131d18)',
                    }}
                  >
                    {meta.displayName}
                  </span>
                  <span
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      color: meta.themeColor,
                    }}
                  >
                    {domainDiscovered} / {domainTotal}
                  </span>
                </div>
                <div
                  style={{
                    width: '100%',
                    height: '5px',
                    borderRadius: '999px',
                    backgroundColor: `${meta.themeColor}33`,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${domainPct}%`,
                      height: '100%',
                      backgroundColor: meta.themeColor,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Collection Tabs + Rank Matrix Lens Toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div
          role="tablist"
          aria-label="Field guide collections"
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          {(
            [
              { id: 'discovered', label: `Discovered (${discoveredIds.size})` },
              { id: 'bookmarked', label: `Bookmarked (${bookmarkedIds.size})` },
              { id: 'milestones', label: 'Evolutionary Milestones' },
              { id: 'all', label: `All Taxa (${totalCount})` },
            ] as const
          ).map((tab) => {
            const active = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(tab.id)}
                data-testid={`field_guide_tab_${tab.id}`}
                style={{
                  minHeight: '48px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor: active
                    ? 'var(--bio-primary, #047857)'
                    : 'var(--bio-surface, #ffffff)',
                  color: active
                    ? 'var(--bio-on-primary, #ffffff)'
                    : 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Lens Toggle (Grid vs Rank Matrix) */}
        <div
          className="fg-lens-toggle"
          style={{
            display: 'inline-flex',
            gap: '6px',
            alignItems: 'center',
          }}
        >
          <button
            type="button"
            aria-pressed={currentLens === 'grid'}
            onClick={() => selectLens('grid')}
            data-testid="field_guide_lens_grid"
            style={{
              minHeight: '48px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                currentLens === 'grid'
                  ? 'var(--bio-surface-variant, #e8f1ec)'
                  : 'var(--bio-surface, #ffffff)',
              color: 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
            }}
          >
            ⊞ Card Grid
          </button>
          <button
            type="button"
            aria-pressed={currentLens === 'matrix'}
            onClick={() => selectLens('matrix')}
            data-testid="field_guide_lens_matrix"
            style={{
              minHeight: '48px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                currentLens === 'matrix'
                  ? 'var(--bio-surface-variant, #e8f1ec)'
                  : 'var(--bio-surface, #ffffff)',
              color: 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
            }}
          >
            ☷ Rank Matrix
          </button>
        </div>
      </div>

      {/* 4. Displayed Taxa (Empty / Rank Matrix / Grid) */}
      {displayedTaxa.length === 0 ? (
        <div
          style={{
            backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
            borderRadius: '16px',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <p
            style={{
              margin: 0,
              fontWeight: 700,
              fontSize: '0.95rem',
              color: 'var(--bio-on-surface, #131d18)',
            }}
          >
            No organisms in this collection view yet
          </p>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: '0.8rem',
              color: 'var(--bio-on-surface-variant, #405349)',
            }}
          >
            Explore the tree or tap &ldquo;Discover New Clade 🎲&rdquo; to expand your field guide.
          </p>
        </div>
      ) : currentLens === 'matrix' ? (
        <div
          className="fg-rank-matrix"
          data-testid="field_guide_rank_matrix"
        >
          {RANK_MATRIX_BUCKETS.map((bucket) => {
            const bucketTaxa = displayedTaxa.filter((taxon) => {
              const lvl =
                taxon.id === 'luca' || taxon.parentId === null
                  ? 0
                  : getRankLevel(taxon.rank);
              return lvl >= bucket.minLevel && lvl <= bucket.maxLevel;
            });

            return (
              <div
                key={bucket.id}
                data-testid={`rank_matrix_col_${bucket.id}`}
                style={{
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  borderRadius: '14px',
                  padding: '10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
                    paddingBottom: '6px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 800,
                      color: 'var(--bio-on-surface, #131d18)',
                    }}
                  >
                    {bucket.label}
                  </div>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      color: 'var(--bio-on-surface-variant, #405349)',
                    }}
                  >
                    Levels {bucket.minLevel}–{bucket.maxLevel} • {bucketTaxa.length} taxa
                  </div>
                </div>

                {bucketTaxa.length === 0 ? (
                  <div
                    style={{
                      fontSize: '0.74rem',
                      color: 'var(--bio-on-surface-variant, #405349)',
                      fontStyle: 'italic',
                      padding: '8px 4px',
                    }}
                  >
                    None in filter
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {bucketTaxa.map((taxon) => {
                      const period = getCladeGeologicalPeriod(
                        toCladeTemporalShape(taxon),
                      );
                      return (
                        <button
                          key={taxon.id}
                          type="button"
                          onClick={() => onSelectTaxon(taxon)}
                          data-testid={`field_guide_card_${taxon.id}`}
                          style={{
                            minHeight: '48px',
                            textAlign: 'left',
                            padding: '8px',
                            borderRadius: '10px',
                            border: '1px solid var(--bio-outline, #c4d5cc)',
                            backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                            }}
                          >
                            <span
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '8px',
                                overflow: 'hidden',
                                flexShrink: 0,
                              }}
                            >
                              <SpeciesImage taxon={taxon} variant="thumb" />
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: '0.8rem',
                                  fontWeight: 800,
                                  color: 'var(--bio-on-surface, #131d18)',
                                }}
                              >
                                {getTaxonShortName(taxon)}
                              </div>
                              <div
                                style={{
                                  fontSize: '0.7rem',
                                  fontStyle: 'italic',
                                  color: 'var(--bio-on-surface-variant, #405349)',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {taxon.scientificName}
                              </div>
                            </div>
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <ExtinctionBadge
                              isExtinct={taxon.isExtinct}
                              extinctionTime={taxon.extinctionTime}
                              compact={true}
                            />
                            <span
                              style={{
                                fontSize: '0.66rem',
                                color: 'var(--bio-on-surface-variant, #405349)',
                              }}
                            >
                              {getRankLabel(taxon.rank)} • {period}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="fg-card-grid taxon-tile-grid">
          {displayedTaxa.map((taxon) => {
            const isDiscovered = discoveredIds.has(taxon.id);
            const isBookmarked = bookmarkedIds.has(taxon.id);
            const domainMeta = getDomainMeta(taxon.domain);
            const traitSnippet =
              taxon.synapomorphy.trim() || taxon.description.trim();

            return (
              <button
                key={taxon.id}
                type="button"
                onClick={() => onSelectTaxon(taxon)}
                data-testid={`field_guide_card_${taxon.id}`}
                className="taxon-rich-card"
                style={{
                  borderColor: isDiscovered
                    ? domainMeta.themeColor
                    : 'var(--bio-outline, #c4d5cc)',
                }}
              >
                <div className="taxon-card-media">
                  <SpeciesImage taxon={taxon} variant="card" />
                  <div className="taxon-card-scrim" aria-hidden="true" />
                  <div style={{ position: 'absolute', top: '6px', left: '6px' }}>
                    <DomainBadge domain={taxon.domain} showLabel={false} />
                  </div>
                  <div
                    style={{
                      position: 'absolute',
                      top: '6px',
                      right: '6px',
                      display: 'flex',
                      gap: '4px',
                    }}
                  >
                    {isBookmarked && (
                      <span
                        aria-label="Bookmarked"
                        style={{
                          backgroundColor: 'rgba(0, 0, 0, 0.72)',
                          color: '#F59E0B',
                          borderRadius: '6px',
                          padding: '2px 6px',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                        }}
                      >
                        ★
                      </span>
                    )}
                    <span
                      style={{
                        backgroundColor: isDiscovered
                          ? 'rgba(4, 120, 87, 0.94)'
                          : 'rgba(0, 0, 0, 0.78)',
                        color: '#ffffff',
                        borderRadius: '6px',
                        padding: '2px 5px',
                        fontSize: '0.62rem',
                        fontWeight: 800,
                      }}
                    >
                      {isDiscovered ? '✓ Logged' : '🔒 Unlogged'}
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
                      fontSize: '0.73rem',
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
                    <span>
                      {getRankLabel(taxon.rank)} • {taxon.temporalRange}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
