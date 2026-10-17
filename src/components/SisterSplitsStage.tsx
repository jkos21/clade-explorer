import { CANONICAL_CLADES, CANONICAL_SPLITS } from '../data/canonicalSplits.ts';
import type { ExplorerState } from '../types/lineage.ts';
import { TaxonThumb } from './TaxonThumb.tsx';

export interface SisterSplitsStageProps {
  state: ExplorerState;
  onSelectSplit: (splitId: string) => void;
  onSelectClade: (cladeId: string) => void;
}

export function SisterSplitsStage({
  state,
  onSelectSplit,
  onSelectClade,
}: SisterSplitsStageProps) {
  const activeSplit =
    CANONICAL_SPLITS.find((s) => s.id === state.activeSplitId) ?? CANONICAL_SPLITS[0];

  const leftNode = CANONICAL_CLADES[activeSplit.leftBranch.cladeId];
  const rightNode = CANONICAL_CLADES[activeSplit.rightBranch.cladeId];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div>
        <h2 style={{ fontSize: '1.05rem' }}>
          ⚖️ Major Evolutionary Splits (Sister-Clade Dichotomies)
        </h2>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
          Compare key vertebrate and dinosaur sibling lineages side by side, then click either
          branch to zoom directly into its ancestors and descendants.
        </p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
        {CANONICAL_SPLITS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`crumb-chip ${s.id === activeSplit.id ? 'active' : ''}`}
            data-select-split={s.id}
            onClick={() => onSelectSplit(s.id)}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div
        style={{
          background: 'var(--bg-primary)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '8px',
          padding: '0.7rem',
          fontSize: '0.82rem',
        }}
      >
        <strong>Geological Context (~{activeSplit.divergenceAgeMa} Ma):</strong>{' '}
        {activeSplit.geologicalContext}
      </div>
      <div className="split-grid">
        <div className="split-branch">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {leftNode && <TaxonThumb node={leftNode} ctx={state} variant="split" />}
            <h3 style={{ color: 'var(--accent-cyan)', fontSize: '0.98rem' }}>
              👈 {activeSplit.leftBranch.label}
            </h3>
          </div>
          <ul
            style={{
              paddingLeft: '1.1rem',
              fontSize: '0.8rem',
              lineHeight: 1.5,
              marginTop: '0.45rem',
            }}
          >
            {activeSplit.leftBranch.keySynapomorphies.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p style={{ fontSize: '0.78rem', marginTop: '0.55rem' }}>
            <strong>Key Examples:</strong> {activeSplit.leftBranch.representativeTaxa.join(', ')}
          </p>
          <p
            style={{
              fontSize: '0.78rem',
              marginTop: '0.3rem',
              color: 'var(--accent-emerald)',
            }}
          >
            <strong>Living Descendants:</strong> {activeSplit.leftBranch.livingDescendants}
          </p>
          <button
            type="button"
            className="action-pill"
            style={{ marginTop: '0.6rem' }}
            data-select-clade={activeSplit.leftBranch.cladeId}
            onClick={() => onSelectClade(activeSplit.leftBranch.cladeId)}
          >
            🔭 Zoom Into {activeSplit.leftBranch.label.split(' ')[0]} &rarr;
          </button>
        </div>
        <div className="split-branch">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {rightNode && <TaxonThumb node={rightNode} ctx={state} variant="split" />}
            <h3 style={{ color: 'var(--accent-amber)', fontSize: '0.98rem' }}>
              👉 {activeSplit.rightBranch.label}
            </h3>
          </div>
          <ul
            style={{
              paddingLeft: '1.1rem',
              fontSize: '0.8rem',
              lineHeight: 1.5,
              marginTop: '0.45rem',
            }}
          >
            {activeSplit.rightBranch.keySynapomorphies.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p style={{ fontSize: '0.78rem', marginTop: '0.55rem' }}>
            <strong>Key Examples:</strong> {activeSplit.rightBranch.representativeTaxa.join(', ')}
          </p>
          <p
            style={{
              fontSize: '0.78rem',
              marginTop: '0.3rem',
              color: 'var(--accent-emerald)',
            }}
          >
            <strong>Living Descendants:</strong> {activeSplit.rightBranch.livingDescendants}
          </p>
          <button
            type="button"
            className="action-pill"
            style={{ marginTop: '0.6rem' }}
            data-select-clade={activeSplit.rightBranch.cladeId}
            onClick={() => onSelectClade(activeSplit.rightBranch.cladeId)}
          >
            🔭 Zoom Into {activeSplit.rightBranch.label.split(' ')[0]} &rarr;
          </button>
        </div>
      </div>
    </div>
  );
}
