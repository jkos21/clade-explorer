import { useEffect, useId, useRef, type ReactElement } from 'react';
import type { AncestryStep, TaxonNode } from '../../domain/contracts.ts';
import {
  getRankLabel,
  getTaxonShortName,
  sanitizeVernacularCommonName,
} from '../../domain/taxonomyDatabase.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';

export interface LineageCladogramSheetProps {
  selectedTaxon: TaxonNode;
  ancestrySteps: readonly AncestryStep[];
  onSelectTaxon: (taxon: TaxonNode) => void;
  onDismiss: () => void;
}

export function LineageCladogramSheet(props: LineageCladogramSheetProps): ReactElement {
  const { selectedTaxon, ancestrySteps, onSelectTaxon, onDismiss } = props;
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

  return (
    <dialog
      ref={dialogRef}
      className="pwa-dialog-sheet lineage-dialog-sheet"
      aria-labelledby={headingId}
      data-testid="lineage_cladogram_modal"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-sheet lineage-sheet">
        <header className="modal-sheet-header">
          <div className="modal-sheet-title-group">
            <div className="modal-sheet-icon-badge" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 18h4l4-10 4 6 4-8h2" />
              </svg>
            </div>
            <div>
              <h1 id={headingId} className="modal-sheet-title">
                Full Evolutionary Cladogram
              </h1>
              <p className="modal-sheet-subtitle">
                LUCA → {getTaxonShortName(selectedTaxon)} ({Math.max(0, ancestrySteps.length - 1)} branching {Math.max(0, ancestrySteps.length - 1) === 1 ? 'step' : 'steps'})
              </p>
            </div>
          </div>

          <button
            type="button"
            className="modal-close-btn"
            data-testid="close_lineage_sheet_button"
            aria-label="Close cladogram"
            onClick={onDismiss}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="modal-sheet-body">
          <div className="lineage-summary-banner">
            <span aria-hidden="true" style={{ fontSize: '1.25rem' }}>◎</span>
            <div>
              <strong>Evolutionary Lineage from LUCA</strong>
              <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>
                {Math.max(0, ancestrySteps.length - 1)} branching {Math.max(0, ancestrySteps.length - 1) === 1 ? 'step' : 'steps'} across ~4.0 billion years
              </div>
            </div>
          </div>

          <ol className="lineage-list">
            {ancestrySteps.map((step, index) => {
              const { taxon } = step;
              const isFirst = index === 0;
              const isLast = index === ancestrySteps.length - 1;
              const nodeClass = [
                'lineage-step-node',
                step.isTarget ? 'is-target' : '',
                step.isRoot ? 'is-root' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <li
                  key={`${taxon.id}-${step.stepIndex}`}
                  className="lineage-step-row"
                  data-testid={`ancestry_step_${taxon.id}`}
                >
                  <div className="lineage-rail" aria-hidden="true">
                    <div
                      className="lineage-rail-line-top"
                      style={{ visibility: isFirst ? 'hidden' : 'visible' }}
                    />
                    <div className={nodeClass}>
                      {step.isTarget ? '★' : step.isRoot ? '◎' : step.stepIndex + 1}
                    </div>
                    <div
                      className="lineage-rail-line-bottom"
                      style={{ visibility: isLast ? 'hidden' : 'visible' }}
                    />
                  </div>

                  <button
                    type="button"
                    className={`lineage-step-card${step.isTarget ? ' is-target' : ''}`}
                    onClick={() => onSelectTaxon(taxon)}
                  >
                    <div className="lineage-step-top">
                      <DomainBadge domain={taxon.domain} showLabel={false} />
                      <span className="rank-pill" style={{ backgroundColor: 'rgba(16, 185, 129, 0.14)', color: 'inherit', borderColor: 'currentColor' }}>
                        {getRankLabel(taxon.rank).toUpperCase()}
                      </span>
                      <span className="lineage-step-age">
                        {step.divergenceAge.trim() || taxon.temporalRange}
                      </span>
                      <ExtinctionBadge isExtinct={taxon.isExtinct} compact />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%' }}>
                      <span
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '10px',
                          overflow: 'hidden',
                          flexShrink: 0,
                          border: '1px solid var(--bio-outline-subtle, rgba(19, 29, 24, 0.12))',
                        }}
                      >
                        <SpeciesImage taxon={taxon} variant="thumb" />
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>
                          {taxon.scientificName}
                        </div>
                        {(() => {
                          const cleanCommon = sanitizeVernacularCommonName(taxon.commonName);
                          return cleanCommon &&
                            cleanCommon.toLowerCase() !== taxon.scientificName.trim().toLowerCase() ? (
                            <div style={{ fontSize: '0.8rem', fontStyle: 'italic', opacity: 0.85 }}>
                              {cleanCommon}
                            </div>
                          ) : null;
                        })()}
                      </div>
                    </div>

                    {taxon.synapomorphy.trim().length > 0 ? (
                      <div className="lineage-step-leap">
                        <strong>Key leap: </strong>
                        <span>{taxon.synapomorphy}</span>
                      </div>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </dialog>
  );
}
