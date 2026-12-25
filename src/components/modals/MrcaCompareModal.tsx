import { useEffect, useId, useRef, type ReactElement } from 'react';
import type {
  MrcaComparisonResult,
  TaxonNode,
} from '../../domain/contracts.ts';
import {
  getDomainMeta,
  getRankLabel,
  getTaxonDisplayName,
  getTaxonShortName,
  taxonomyDatabase,
} from '../../domain/taxonomyDatabase.ts';
import type { OnlineMrcaVerificationResult } from '../../services/contracts.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';

export interface MrcaCompareModalProps {
  comparison: MrcaComparisonResult | null;
  focalTaxon?: TaxonNode;
  compareSearchQuery: string;
  compareSearchResults: readonly TaxonNode[];
  isSearchingCompareOnline: boolean;
  isResolvingCompareTarget: boolean;
  otolVerification?: OnlineMrcaVerificationResult | null;
  isVerifyingOtol?: boolean;
  onVerifyOtol?: () => void;
  onCompareSearchQueryChange: (query: string) => void;
  onSelectCompareTarget: (taxon: TaxonNode) => void;
  onSwapComparedTaxa: () => void;
  onJumpToTaxon: (taxon: TaxonNode) => void;
  onDismiss: () => void;
}

const QUICK_SUGGESTION_IDS: readonly string[] = [
  'homo-sapiens',
  'bradypus-variegatus',
  'octopoda',
  'tyrannosaurus-rex',
  'pan',
  'ginkgo-biloba',
  'amanita-muscaria',
  'escherichia-coli',
];

interface EndpointCardProps {
  label: string;
  taxon: TaxonNode;
  stepsFromMrca: number | null;
  onClick: () => void;
}

function CompareEndpointCard({
  label,
  taxon,
  stepsFromMrca,
  onClick,
}: EndpointCardProps): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex: '1 1 180px',
        textAlign: 'left',
        padding: '12px',
        borderRadius: '14px',
        border: '1px solid var(--bio-outline, #c4d5cc)',
        backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        minHeight: '48px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          width: '100%',
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            fontSize: '0.68rem',
            fontWeight: 800,
            color: 'var(--bio-primary, #10B981)',
            letterSpacing: '0.04em',
          }}
        >
          {label}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <DomainBadge domain={taxon.domain} showLabel={false} />
          <ExtinctionBadge
            isExtinct={taxon.isExtinct}
            extinctionTime={taxon.extinctionTime}
            compact={true}
          />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%' }}>
        <div
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          <SpeciesImage taxon={taxon} variant="thumb" />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontWeight: 800,
              fontSize: '0.88rem',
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
            }}
          >
            {taxon.scientificName}
          </div>
        </div>
      </div>

      {stepsFromMrca !== null && (
        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: 'var(--bio-on-surface-variant, #405349)',
          }}
        >
          {stepsFromMrca} steps after split
        </div>
      )}
    </button>
  );
}

export function MrcaCompareModal({
  comparison,
  focalTaxon,
  compareSearchQuery,
  compareSearchResults,
  isSearchingCompareOnline,
  isResolvingCompareTarget,
  otolVerification,
  isVerifyingOtol = false,
  onVerifyOtol,
  onCompareSearchQueryChange,
  onSelectCompareTarget,
  onSwapComparedTaxa,
  onJumpToTaxon,
  onDismiss,
}: MrcaCompareModalProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (typeof dialog.showModal === 'function' && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore if already open or unsupported in test DOM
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

  const organismA = comparison?.taxonA ?? focalTaxon ?? null;
  const quickSuggestions: TaxonNode[] = [];
  for (const id of QUICK_SUGGESTION_IDS) {
    const candidate =
      id === 'pan'
        ? taxonomyDatabase.getTaxonById('pan-troglodytes') ??
          taxonomyDatabase.getTaxonById('pan')
        : taxonomyDatabase.getTaxonById(id);
    if (candidate && candidate.id !== organismA?.id) {
      quickSuggestions.push(candidate);
    }
  }

  const otolMatchedTaxon = otolVerification?.matchedLocalTaxonId
    ? taxonomyDatabase.getTaxonById(otolVerification.matchedLocalTaxonId)
    : null;

  return (
    <dialog
      ref={dialogRef}
      className="pwa-dialog-sheet"
      aria-labelledby={headingId}
      data-testid="mrca_compare_modal"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{
        padding: 0,
        border: '1px solid var(--bio-outline, #c4d5cc)',
        borderRadius: '22px',
        backgroundColor: 'var(--bio-surface, #ffffff)',
        color: 'var(--bio-on-surface, #131d18)',
        width: 'min(96vw, 820px)',
        maxHeight: '90dvh',
        overflow: 'hidden',
        margin: 'auto',
      }}
    >
      <div
        className="modal-surface"
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '90dvh',
        }}
      >
        {/* Modal Header */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 18px',
            borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
          }}
        >
          <div>
            <h1
              id={headingId}
              style={{
                margin: 0,
                fontSize: '1.1rem',
                fontWeight: 800,
                color: 'var(--bio-on-surface, #131d18)',
              }}
            >
              ⇄ Common Ancestor (MRCA) Finder
            </h1>
            <p
              style={{
                margin: '2px 0 0',
                fontSize: '0.78rem',
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              Compare any two organisms to find where their lineages diverged
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close comparator"
            data-testid="close_mrca_modal_button"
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

        {/* Search & Quick Picks */}
        <div
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input
              type="search"
              autoFocus
              value={compareSearchQuery}
              onChange={(e) => onCompareSearchQueryChange(e.target.value)}
              placeholder={`Compare ${organismA ? getTaxonShortName(organismA) : 'selected'} against any species or clade...`}
              aria-label="Search second species or clade"
              data-testid="mrca_target_search_input"
              style={{
                flex: 1,
                minHeight: '48px',
                padding: '0 14px',
                borderRadius: '14px',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                color: 'var(--bio-on-surface, #131d18)',
                fontSize: '0.88rem',
              }}
            />
            {compareSearchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onCompareSearchQueryChange('')}
                aria-label="Clear compare search"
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

          {(isSearchingCompareOnline || isResolvingCompareTarget) && (
            <div
              role="status"
              style={{
                fontSize: '0.76rem',
                fontWeight: 600,
                color: 'var(--bio-primary, #10B981)',
              }}
            >
              {isResolvingCompareTarget
                ? 'Resolving lineage to LUCA...'
                : 'Searching local and online registries...'}
            </div>
          )}

          {compareSearchQuery.trim().length > 0 &&
          compareSearchResults.length > 0 ? (
            <div
              style={{
                maxHeight: '200px',
                overflowY: 'auto',
                borderRadius: '12px',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                backgroundColor: 'var(--bio-surface, #ffffff)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {compareSearchResults.slice(0, 10).map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => onSelectCompareTarget(candidate)}
                  style={{
                    minHeight: '48px',
                    padding: '8px 12px',
                    border: 'none',
                    borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
                    backgroundColor: 'transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        flexShrink: 0,
                        border: '1px solid var(--bio-outline-subtle, rgba(19, 29, 24, 0.12))',
                      }}
                    >
                      <SpeciesImage taxon={candidate} variant="thumb" />
                    </span>
                    <DomainBadge domain={candidate.domain} showLabel={false} />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          color: 'var(--bio-on-surface, #131d18)',
                        }}
                      >
                        {getTaxonDisplayName(candidate)}
                      </div>
                      <div
                        style={{
                          fontSize: '0.72rem',
                          color: 'var(--bio-primary, #10B981)',
                        }}
                      >
                        {getRankLabel(candidate.rank)}
                      </div>
                    </div>
                  </div>
                  <ExtinctionBadge
                    isExtinct={candidate.isExtinct}
                    extinctionTime={candidate.extinctionTime}
                    compact={true}
                  />
                </button>
              ))}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                gap: '8px',
                overflowX: 'auto',
                paddingBottom: '2px',
              }}
            >
              {quickSuggestions.map((suggestion) => {
                const isCurrentB = suggestion.id === comparison?.taxonB.id;
                return (
                  <button
                    key={suggestion.id}
                    type="button"
                    onClick={() => onSelectCompareTarget(suggestion)}
                    data-testid={`mrca_quick_pick_${suggestion.id}`}
                    style={{
                      minHeight: '48px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: `1px solid ${
                        isCurrentB
                          ? 'var(--bio-primary, #047857)'
                          : 'var(--bio-outline, #c4d5cc)'
                      }`,
                      backgroundColor: isCurrentB
                        ? 'var(--bio-primary, #047857)'
                        : 'var(--bio-surface-variant, #e8f1ec)',
                      color: isCurrentB
                        ? 'var(--bio-on-primary, #ffffff)'
                        : 'var(--bio-on-surface, #131d18)',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    vs. {getTaxonShortName(suggestion)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Comparison Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {/* Endpoint Cards A & B (with focalTaxon fallback when comparison is null) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            {organismA && (
              <CompareEndpointCard
                label="ORGANISM A"
                taxon={organismA}
                stepsFromMrca={comparison ? comparison.branchToA.length : null}
                onClick={() => onJumpToTaxon(organismA)}
              />
            )}

            <button
              type="button"
              onClick={onSwapComparedTaxa}
              disabled={!comparison}
              aria-label="Swap compared organisms"
              data-testid="mrca_swap_button"
              style={{
                minWidth: '48px',
                minHeight: '48px',
                borderRadius: '999px',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                color: 'var(--bio-on-surface, #131d18)',
                fontWeight: 800,
                fontSize: '1rem',
                cursor: comparison ? 'pointer' : 'not-allowed',
                opacity: comparison ? 1 : 0.5,
                flexShrink: 0,
              }}
            >
              ⇄
            </button>

            {comparison ? (
              <CompareEndpointCard
                label="ORGANISM B"
                taxon={comparison.taxonB}
                stepsFromMrca={comparison.branchToB.length}
                onClick={() => onJumpToTaxon(comparison.taxonB)}
              />
            ) : (
              <div
                style={{
                  flex: '1 1 180px',
                  padding: '16px',
                  borderRadius: '14px',
                  border: '1px dashed var(--bio-outline, #c4d5cc)',
                  backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                  color: 'var(--bio-on-surface-variant, #405349)',
                  fontSize: '0.82rem',
                  textAlign: 'center',
                }}
              >
                Pick an Organism B from search or quick picks above to compute the shared ancestor.
              </div>
            )}
          </div>

          {comparison && (
            <>
              {/* MRCA Hero Card + OTOL v3 Verification */}
              <article
                data-testid={`mrca_result_card_${comparison.mrca.id}`}
                style={{
                  borderRadius: '16px',
                  border: '1.5px solid var(--bio-primary, #10B981)',
                  backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                  padding: '14px',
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
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: 'var(--bio-primary, #10B981)',
                      letterSpacing: '0.05em',
                    }}
                  >
                    ⑂ MOST RECENT COMMON ANCESTOR (MRCA)
                  </span>
                  <span
                    style={{
                      backgroundColor: 'var(--bio-surface, #ffffff)',
                      borderRadius: '8px',
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: 'var(--bio-on-surface, #131d18)',
                    }}
                  >
                    {comparison.sharedPathFromLuca.length} shared steps
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '58px',
                      height: '58px',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    <SpeciesImage taxon={comparison.mrca} variant="thumb" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button
                      type="button"
                      onClick={() => onJumpToTaxon(comparison.mrca)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        minWidth: '48px',
                        minHeight: '48px',
                        background: 'none',
                        border: 'none',
                        padding: '4px 0',
                        margin: 0,
                        fontWeight: 800,
                        fontSize: '1.05rem',
                        color: 'var(--bio-on-surface, #131d18)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {getTaxonDisplayName(comparison.mrca)} ↗
                    </button>
                    <div
                      style={{
                        marginTop: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          color: 'var(--bio-primary, #10B981)',
                        }}
                      >
                        ⏱ {comparison.mrca.temporalRange} • {comparison.mrca.geologicalPeriod}
                      </span>
                      <ExtinctionBadge
                        isExtinct={comparison.mrca.isExtinct}
                        extinctionTime={comparison.mrca.extinctionTime}
                        compact={true}
                      />
                    </div>
                    {comparison.mrca.synapomorphy.trim().length > 0 && (
                      <p
                        style={{
                          margin: '4px 0 0',
                          fontSize: '0.78rem',
                          color: 'var(--bio-on-surface-variant, #405349)',
                        }}
                      >
                        Shared Trait: {comparison.mrca.synapomorphy}
                      </p>
                    )}
                  </div>
                </div>

                {/* Live OTOL v3 Synthetic MRCA Verification */}
                {(onVerifyOtol || otolVerification || isVerifyingOtol) && (
                  <div
                    data-testid="otol_verification_bar"
                    style={{
                      borderTop: '1px solid var(--bio-outline, #c4d5cc)',
                      paddingTop: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    {otolVerification ? (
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
                            backgroundColor: 'rgba(16, 185, 129, 0.16)',
                            color: 'var(--bio-extant, #047857)',
                            borderRadius: '8px',
                            padding: '4px 10px',
                            fontSize: '0.75rem',
                            fontWeight: 800,
                          }}
                        >
                          ✓ OTOL v3 Synthetic MRCA: {otolVerification.mrcaName} (
                          {otolVerification.mrcaRank})
                          {otolVerification.ottId
                            ? ` • OTT #${otolVerification.ottId}`
                            : ''}
                        </span>
                        {otolMatchedTaxon && (
                          <button
                            type="button"
                            onClick={() => onJumpToTaxon(otolMatchedTaxon)}
                            style={{
                              minHeight: '48px',
                              padding: '0 10px',
                              borderRadius: '8px',
                              border: '1px solid var(--bio-outline, #c4d5cc)',
                              backgroundColor: 'var(--bio-surface, #ffffff)',
                              color: 'var(--bio-on-surface, #131d18)',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Focus {getTaxonShortName(otolMatchedTaxon)}
                          </button>
                        )}
                      </div>
                    ) : (
                      <span
                        style={{
                          fontSize: '0.76rem',
                          color: 'var(--bio-on-surface-variant, #405349)',
                        }}
                      >
                        {isVerifyingOtol
                          ? 'Querying Open Tree of Life v3 synthetic phylogeny...'
                          : 'Cross-check this MRCA against Open Tree of Life v3.'}
                      </span>
                    )}

                    {onVerifyOtol && (
                      <button
                        type="button"
                        onClick={onVerifyOtol}
                        disabled={isVerifyingOtol}
                        data-testid="verify_otol_mrca_button"
                        style={{
                          minHeight: '48px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid var(--bio-outline, #c4d5cc)',
                          backgroundColor: 'var(--bio-surface, #ffffff)',
                          color: 'var(--bio-on-surface, #131d18)',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          cursor: isVerifyingOtol ? 'wait' : 'pointer',
                        }}
                      >
                        {isVerifyingOtol
                          ? 'Verifying OTOL v3...'
                          : 'Verify with OTOL v3'}
                      </button>
                    )}
                  </div>
                )}
              </article>

              {/* Side-by-Side Diverging Evolutionary Paths */}
              <div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    color: 'var(--bio-primary, #10B981)',
                    letterSpacing: '0.04em',
                    marginBottom: '8px',
                  }}
                >
                  DIVERGING EVOLUTIONARY PATHS AFTER{' '}
                  {comparison.mrca.scientificName.toUpperCase()}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {[
                    {
                      title: `Path to ${getTaxonShortName(comparison.taxonA)}`,
                      steps: comparison.branchToA,
                    },
                    {
                      title: `Path to ${getTaxonShortName(comparison.taxonB)}`,
                      steps: comparison.branchToB,
                    },
                  ].map((branch) => (
                    <div
                      key={branch.title}
                      style={{
                        backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                        borderRadius: '12px',
                        padding: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          color: 'var(--bio-on-surface, #131d18)',
                        }}
                      >
                        🌿 {branch.title}
                      </div>
                      {branch.steps.length === 0 ? (
                        <div
                          style={{
                            fontSize: '0.76rem',
                            fontStyle: 'italic',
                            color: 'var(--bio-on-surface-variant, #405349)',
                          }}
                        >
                          This clade is the common ancestor itself.
                        </div>
                      ) : (
                        branch.steps.map((stepNode, idx) => (
                          <button
                            key={stepNode.id}
                            type="button"
                            onClick={() => onJumpToTaxon(stepNode)}
                            style={{
                              minHeight: '48px',
                              textAlign: 'left',
                              padding: '8px 10px',
                              borderRadius: '10px',
                              border: '1px solid var(--bio-outline, #c4d5cc)',
                              backgroundColor: 'var(--bio-surface, #ffffff)',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '2px',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '6px',
                                width: '100%',
                              }}
                            >
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  color: getDomainMeta(stepNode.domain).themeColor,
                                }}
                              >
                                {idx + 1}. {getRankLabel(stepNode.rank).toUpperCase()}
                              </span>
                              {stepNode.isExtinct && (
                                <ExtinctionBadge
                                  isExtinct={true}
                                  extinctionTime={stepNode.extinctionTime}
                                  compact={true}
                                />
                              )}
                            </div>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: '0.8rem',
                                color: 'var(--bio-on-surface, #131d18)',
                              }}
                            >
                              {stepNode.scientificName}
                            </div>
                            {stepNode.commonName && (
                              <div
                                style={{
                                  fontSize: '0.72rem',
                                  fontStyle: 'italic',
                                  color: 'var(--bio-on-surface-variant, #405349)',
                                }}
                              >
                                {stepNode.commonName}
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Shared Lineage Strip from LUCA to MRCA */}
              <div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    color: 'var(--bio-on-surface-variant, #405349)',
                    letterSpacing: '0.04em',
                    marginBottom: '6px',
                  }}
                >
                  SHARED LINEAGE FROM LUCA TO{' '}
                  {comparison.mrca.scientificName.toUpperCase()} (
                  {comparison.sharedPathFromLuca.length} STEPS)
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: '8px',
                    overflowX: 'auto',
                    paddingBottom: '4px',
                  }}
                >
                  {comparison.sharedPathFromLuca.map((sharedNode) => {
                    const isMrca = sharedNode.id === comparison.mrca.id;
                    return (
                      <button
                        key={sharedNode.id}
                        type="button"
                        onClick={() => onJumpToTaxon(sharedNode)}
                        style={{
                          minHeight: '48px',
                          padding: '6px 12px',
                          borderRadius: '10px',
                          border: `1px solid ${
                            isMrca
                              ? 'var(--bio-primary, #047857)'
                              : 'var(--bio-outline, #c4d5cc)'
                          }`,
                          backgroundColor: isMrca
                            ? 'var(--bio-primary, #047857)'
                            : 'var(--bio-surface-variant, #e8f1ec)',
                          color: isMrca
                            ? 'var(--bio-on-primary, #ffffff)'
                            : 'var(--bio-on-surface, #131d18)',
                          textAlign: 'left',
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '0.64rem', fontWeight: 800 }}>
                          {getRankLabel(sharedNode.rank).toUpperCase()}
                        </div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                          {getTaxonShortName(sharedNode)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
