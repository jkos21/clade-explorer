import type { ReactElement } from 'react';
import type { AncestryStep, TaxonNode } from '../../domain/contracts.ts';
import { getRankLabel, getTaxonShortName } from '../../domain/taxonomyDatabase.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';

export interface LineageCladogramSheetProps {
  selectedTaxon: TaxonNode;
  ancestrySteps: readonly AncestryStep[];
  onSelectTaxon: (taxon: TaxonNode) => void;
  onDismiss: () => void;
}

export function LineageCladogramSheet(props: LineageCladogramSheetProps): ReactElement {
  const { selectedTaxon, ancestrySteps, onSelectTaxon, onDismiss } = props;

  return (
    <div
      className="modal-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lineage-sheet-title"
      data-testid="lineage_cladogram_modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDismiss();
        }
      }}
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
              <h1 id="lineage-sheet-title" className="modal-sheet-title">
                Full Evolutionary Cladogram
              </h1>
              <p className="modal-sheet-subtitle">
                LUCA → {getTaxonShortName(selectedTaxon)} ({ancestrySteps.length} branching steps)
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
                {ancestrySteps.length} branching steps across ~4.0 billion years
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

                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>
                        {taxon.scientificName}
                      </div>
                      {taxon.commonName && taxon.commonName.trim().length > 0 ? (
                        <div style={{ fontSize: '0.8rem', fontStyle: 'italic', opacity: 0.85 }}>
                          {taxon.commonName}
                        </div>
                      ) : null}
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
    </div>
  );
}
