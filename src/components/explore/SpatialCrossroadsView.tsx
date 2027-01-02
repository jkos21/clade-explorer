import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { AncestryStep, TaxonNode } from '../../domain/contracts.ts';
import {
  getRankLabel,
  getTaxonCardSnippet,
  getTaxonDisplayName,
  getTaxonShortName,
  taxonomyDatabase,
} from '../../domain/taxonomyDatabase.ts';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';

export interface SpatialCrossroadsViewProps {
  selectedTaxon: TaxonNode;
  parentTaxon: TaxonNode | null;
  directChildren: readonly TaxonNode[];
  sisterTaxa: readonly TaxonNode[];
  ancestrySteps: readonly AncestryStep[];
  isLoadingDetails: boolean;
  getChildCount?: (taxonId: string) => number;
  getChildNodes?: (taxonId: string) => readonly TaxonNode[];
  isCachedTaxon?: (taxonId: string) => boolean;
  onSelectTaxon: (taxon: TaxonNode) => void;
  onOpenLineageSheet: () => void;
  onOpenPaleoMapSheet?: () => void;
  onOpenCompareWith: (taxon: TaxonNode) => void;
}

export function SpatialCrossroadsView(props: SpatialCrossroadsViewProps): ReactElement {
  const {
    selectedTaxon,
    parentTaxon,
    directChildren,
    sisterTaxa,
    ancestrySteps,
    isLoadingDetails,
    getChildCount,
    getChildNodes,
    isCachedTaxon,
    onSelectTaxon,
    onOpenLineageSheet,
    onOpenPaleoMapSheet,
    onOpenCompareWith,
  } = props;

  const [expandedChildIds, setExpandedChildIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const ribbonRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    setExpandedChildIds(new Set());
  }, [selectedTaxon.id]);

  useEffect(() => {
    const container = ribbonRef.current;
    if (!container) return;
    container.scrollLeft = container.scrollWidth;
  }, [selectedTaxon.id, ancestrySteps.length]);

  const resolveChildNodes =
    getChildNodes ?? ((taxonId: string) => taxonomyDatabase.getChildren(taxonId));
  const resolveChildCount =
    getChildCount ?? ((taxonId: string) => resolveChildNodes(taxonId).length);
  const resolveIsCached =
    isCachedTaxon ?? ((taxonId: string) => taxonomyDatabase.isAbsorbedTaxon(taxonId));

  const extantCount = directChildren.filter((child) => !child.isExtinct).length;
  const extinctCount = directChildren.filter((child) => child.isExtinct).length;
  const isTerminalSpeciesRank =
    selectedTaxon.rank === 'species' || selectedTaxon.rank === 'subspecies';

  function toggleExpandedChild(childId: string): void {
    setExpandedChildIds((prev) => {
      const next = new Set(prev);
      if (next.has(childId)) {
        next.delete(childId);
      } else {
        next.add(childId);
      }
      return next;
    });
  }

  return (
    <div className="crossroads-container" data-testid="spatial_crossroads_view">
      {/* 1. ↑ Immediate Ancestor */}
      <section className="crossroads-section" data-section="ancestor" aria-label="Immediate ancestor">
        {parentTaxon ? (
          <>
            <button
              type="button"
              className="ancestor-connector-card"
              data-testid={`jump_parent_${parentTaxon.id}`}
              onClick={() => onSelectTaxon(parentTaxon)}
            >
              <span className="ancestor-connector-thumb">
                <SpeciesImage taxon={parentTaxon} variant="thumb" />
              </span>
              <span className="ancestor-connector-meta">
                <span className="ancestor-kicker">
                  ↑ CONVERGE UP TO IMMEDIATE ANCESTOR ({getRankLabel(parentTaxon.rank).toUpperCase()})
                </span>
                <span className="ancestor-title">{getTaxonDisplayName(parentTaxon)}</span>
                <span className="ancestor-subrow">
                  <ExtinctionBadge isExtinct={parentTaxon.isExtinct} compact />
                  {parentTaxon.temporalRange.trim() ? (
                    <span>{parentTaxon.temporalRange}</span>
                  ) : null}
                </span>
              </span>
              <span aria-hidden="true" style={{ fontWeight: 800 }}>↑</span>
            </button>
            <div className="phylo-stem" aria-hidden="true" />
          </>
        ) : (
          <div className="luca-origin-banner">
            <span aria-hidden="true">◎</span>
            <span>Origin of All Cellular Life (~4.0 BYA)</span>
          </div>
        )}
      </section>

      {/* 2. ↓ Diverging Daughter Lineages */}
      <section className="crossroads-section" data-section="descendants" aria-label="Diverging daughter lineages">
        <div className="crossroads-sticky-bar" data-testid="descendants_sticky_header">
          <div className="crossroads-section-header crossroads-section-header--sticky">
            <h2 className="crossroads-section-title">
              <span aria-hidden="true">↓</span>
              <span>
                DIVERGING DAUGHTER LINEAGES OF {getTaxonShortName(selectedTaxon).toUpperCase()} ({directChildren.length})
              </span>
            </h2>
            {directChildren.length > 0 ? (
              <div className="crossroads-counts">
                {extantCount > 0 ? (
                  <span className="count-extant">{extantCount} Extant</span>
                ) : null}
                {extinctCount > 0 ? (
                  <span className="count-extinct">{extinctCount} Extinct</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {directChildren.length > 0 ? (
          <div className="daughters-grid">
            {directChildren.map((child) => {
              const subCladeCount = resolveChildCount(child.id);
              const isExpanded = expandedChildIds.has(child.id);
              const grandChildren = isExpanded ? resolveChildNodes(child.id) : [];
              const snippet = getTaxonCardSnippet(child, subCladeCount);

              return (
                <div key={child.id} className="daughter-card-wrapper">
                  <div className="daughter-card" data-testid={`descendant_node_${child.id}`}>
                    <button
                      type="button"
                      className="daughter-card-trigger"
                      onClick={() => onSelectTaxon(child)}
                    >
                      <div className="daughter-card-media">
                        <SpeciesImage taxon={child} variant="card" />
                        <div className="card-media-overlay-top">
                          <span className="card-rank-tag">
                            {getRankLabel(child.rank).toUpperCase()}
                          </span>
                          <ExtinctionBadge isExtinct={child.isExtinct} compact />
                        </div>
                        {subCladeCount > 0 ? (
                          <span className="card-subclade-tag">
                            {subCladeCount} sub-clades
                          </span>
                        ) : null}
                      </div>
                      <div className="daughter-card-body">
                        <span className="taxon-card-common">
                          {getTaxonShortName(child)}
                        </span>
                        <span className="taxon-card-sci">{child.scientificName}</span>
                        {snippet ? (
                          <span className="taxon-card-snippet">{snippet}</span>
                        ) : null}
                      </div>
                    </button>

                    {subCladeCount > 0 ? (
                      <button
                        type="button"
                        className="daughter-expand-btn"
                        data-testid={`expand_branch_${child.id}`}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpandedChild(child.id)}
                      >
                        <span>
                          {isExpanded
                            ? 'Hide sub-clades'
                            : `Peek ${subCladeCount} sub-clades`}
                        </span>
                        <span aria-hidden="true">{isExpanded ? '▲' : '▼'}</span>
                      </button>
                    ) : null}
                  </div>

                  {isExpanded && grandChildren.length > 0 ? (
                    <div className="grandchild-branch-list">
                      {grandChildren.map((grandChild) => (
                        <button
                          key={grandChild.id}
                          type="button"
                          className="grandchild-row-btn"
                          onClick={() => onSelectTaxon(grandChild)}
                        >
                          <span>
                            <strong>{getTaxonShortName(grandChild)}</strong>{' '}
                            <em>({grandChild.scientificName})</em>
                          </span>
                          <ExtinctionBadge isExtinct={grandChild.isExtinct} compact />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : !isLoadingDetails || isTerminalSpeciesRank ? (
          <div className="terminal-leaf-card">
            <div className="terminal-leaf-header">
              <div
                className={`terminal-leaf-icon ${
                  selectedTaxon.isExtinct ? 'is-extinct' : 'is-extant'
                }`}
                aria-hidden="true"
              >
                {selectedTaxon.isExtinct ? '⏳' : '🌿'}
              </div>
              <div>
                <strong>Leaf on the Tree of Life</strong>
                <div style={{ fontSize: '0.8rem', opacity: 0.85 }}>
                  {selectedTaxon.isExtinct
                    ? `Terminal extinct lineage • ${
                        selectedTaxon.extinctionTime?.trim() || selectedTaxon.temporalRange
                      }`
                    : 'Living terminal species (Extant today)'}
                </div>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem' }}>
              {selectedTaxon.isExtinct
                ? `${getTaxonDisplayName(selectedTaxon)} represents a terminal fossil tip on this evolutionary branch with no surviving descendant lineages.`
                : `${getTaxonDisplayName(selectedTaxon)} is an extant tip on the Tree of Life. Compare it with any other organism to trace their Most Recent Common Ancestor!`}
            </p>
            <button
              type="button"
              className="tonal-action-btn"
              onClick={() => onOpenCompareWith(selectedTaxon)}
            >
              <span>Compare MRCA with another species</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* 3. ↔ Sister Lineages */}
      <section className="crossroads-section" data-section="sisters" aria-label="Sister lineages">
        <div className="crossroads-section-header">
          <h2 className="crossroads-section-title">
            <span aria-hidden="true">↔</span>
            <span>
              SISTER LINEAGES FROM{' '}
              {(parentTaxon ? getTaxonShortName(parentTaxon) : 'SHARED ANCESTOR').toUpperCase()}{' '}
              ({sisterTaxa.length})
            </span>
          </h2>
        </div>

        {sisterTaxa.length > 0 ? (
          <div className="sisters-carousel">
            {sisterTaxa.map((sibling) => {
              const isCached = resolveIsCached(sibling.id);
              return (
                <article
                  key={sibling.id}
                  className="sister-card"
                  data-testid={`sibling_node_${sibling.id}`}
                >
                  <button
                    type="button"
                    className="sister-card-select"
                    onClick={() => onSelectTaxon(sibling)}
                  >
                    <div className="sister-card-media">
                      <SpeciesImage taxon={sibling} variant="card" />
                      <div className="card-media-overlay-top">
                        <span className="card-rank-tag">
                          {getRankLabel(sibling.rank).toUpperCase()}
                        </span>
                      </div>
                    </div>
                    <div className="daughter-card-body">
                      <div className="sister-card-badges">
                        <ExtinctionBadge isExtinct={sibling.isExtinct} compact />
                        {isCached ? <span className="cached-pill">Cached</span> : null}
                      </div>
                      <span className="taxon-card-common">
                        {getTaxonShortName(sibling)}
                      </span>
                      <span className="taxon-card-sci">{sibling.scientificName}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="sister-compare-btn"
                    onClick={() => onOpenCompareWith(sibling)}
                  >
                    Compare ⇄
                  </button>
                </article>
              );
            })}
          </div>
        ) : !isLoadingDetails ? (
          <div className="terminal-leaf-card">
            <strong>
              {parentTaxon === null
                ? `${selectedTaxon.scientificName} is at the Root of Life`
                : 'Monotypic / Sole Recorded Branch'}
            </strong>
            <p style={{ margin: 0, fontSize: '0.82rem' }}>
              {parentTaxon === null
                ? 'LUCA is the Last Universal Common Ancestor of all cellular organisms on Earth and has no parent or sibling clades.'
                : `${selectedTaxon.scientificName} is currently the sole recorded lineage under ${getTaxonDisplayName(parentTaxon)} in the local and online taxonomy cache.`}
            </p>
          </div>
        ) : null}
      </section>

      {/* 4. ⏳ Deep Time-Lapse Ribbon */}
      <section className="crossroads-section" data-section="timeline" aria-label="Deep time-lapse ribbon">
        <div className="timelapse-card">
          <h2 className="crossroads-section-title">
            <span aria-hidden="true">⏳</span>
            <span>DEEP TIME-LAPSE RIBBON (LUCA → PRESENT)</span>
          </h2>

          {ancestrySteps.length > 0 ? (
            <nav aria-label="Evolutionary lineage steps">
              <ol ref={ribbonRef} className="timelapse-ribbon">
                {ancestrySteps.map((step, idx) => {
                  const isCurrent = step.taxon.id === selectedTaxon.id;
                  const shortName = getTaxonShortName(step.taxon);
                  const sciName = step.taxon.scientificName.trim();
                  const hasDistinctSciName =
                    shortName.trim().toLowerCase() !== sciName.toLowerCase();
                  const rankLabel = getRankLabel(step.taxon.rank).toUpperCase();
                  return (
                    <li
                      key={`${step.taxon.id}-${idx}`}
                      className="timelapse-step-item"
                    >
                      <button
                        type="button"
                        className={`timelapse-step-btn${isCurrent ? ' is-current' : ''}`}
                        data-testid={`ancestry_step_${step.taxon.id}`}
                        aria-current={isCurrent ? 'step' : undefined}
                        onClick={() => onSelectTaxon(step.taxon)}
                      >
                        {isCurrent ? (
                          <>
                            <span className="timelapse-current-primary">
                              <span>{idx + 1}.</span>
                              <span>{shortName}</span>
                            </span>
                            <span className="timelapse-current-sub">
                              {hasDistinctSciName ? (
                                <em className="timelapse-current-sci">{sciName}</em>
                              ) : (
                                <span className="timelapse-current-tag">Selected</span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="timelapse-current-rank">{rankLabel}</span>
                            </span>
                          </>
                        ) : (
                          <>
                            <span>{idx + 1}.</span>
                            <span>{shortName}</span>
                          </>
                        )}
                      </button>
                      {idx < ancestrySteps.length - 1 ? (
                        <span className="timelapse-arrow" aria-hidden="true">→</span>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </nav>
          ) : null}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              type="button"
              className="primary-action-btn"
              onClick={onOpenLineageSheet}
            >
              <span>Open Full Cladogram ({ancestrySteps.length} Steps)</span>
            </button>
            {onOpenPaleoMapSheet ? (
              <button
                type="button"
                className="tonal-action-btn"
                data-testid="timelapse_open_paleomap_button"
                onClick={onOpenPaleoMapSheet}
              >
                <span>🗺️ Open 2D Paleogeographic Atlas</span>
              </button>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
