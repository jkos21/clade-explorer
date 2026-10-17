import { CANONICAL_CLADES, CANONICAL_SPLITS } from '../data/canonicalSplits.ts';
import type { ExplorerState } from '../types/lineage.ts';
import { renderTaxonThumbHtml } from './taxonThumb.ts';

export function renderSisterCladeSplits(state: ExplorerState): string {
  const activeSplit =
    CANONICAL_SPLITS.find((s) => s.id === state.activeSplitId) ?? CANONICAL_SPLITS[0];

  const splitTabs = CANONICAL_SPLITS.map(
    (s) => `
      <button class="crumb-chip ${s.id === activeSplit.id ? 'active' : ''}" data-select-split="${s.id}">
        ${s.title}
      </button>
    `,
  ).join('');

  const leftNode = CANONICAL_CLADES[activeSplit.leftBranch.cladeId];
  const rightNode = CANONICAL_CLADES[activeSplit.rightBranch.cladeId];

  return `
    <div style="display:flex;flex-direction:column;gap:0.75rem;">
      <div>
        <h2 style="font-size:1.05rem;">⚖️ Major Evolutionary Splits (Sister-Clade Dichotomies)</h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.2rem;">
          Compare key vertebrate and dinosaur sibling lineages side by side, then click either branch to zoom directly into its ancestors and descendants.
        </p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.35rem;">${splitTabs}</div>
      <div style="background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;padding:0.7rem;font-size:0.82rem;">
        <strong>Geological Context (~${activeSplit.divergenceAgeMa} Ma):</strong> ${activeSplit.geologicalContext}
      </div>
      <div class="split-grid">
        <div class="split-branch">
          <div style="display:flex;align-items:center;gap:0.65rem;">
            ${leftNode ? renderTaxonThumbHtml(leftNode, state, 'split') : ''}
            <h3 style="color:var(--accent-cyan);font-size:0.98rem;">👈 ${activeSplit.leftBranch.label}</h3>
          </div>
          <ul style="padding-left:1.1rem;font-size:0.8rem;line-height:1.5;margin-top:0.45rem;">
            ${activeSplit.leftBranch.keySynapomorphies.map((t) => `<li>${t}</li>`).join('')}
          </ul>
          <p style="font-size:0.78rem;margin-top:0.55rem;"><strong>Key Examples:</strong> ${activeSplit.leftBranch.representativeTaxa.join(', ')}</p>
          <p style="font-size:0.78rem;margin-top:0.3rem;color:var(--accent-emerald);"><strong>Living Descendants:</strong> ${activeSplit.leftBranch.livingDescendants}</p>
          <button class="action-pill" style="margin-top:0.6rem;" data-select-clade="${activeSplit.leftBranch.cladeId}">
            🔭 Zoom Into ${activeSplit.leftBranch.label.split(' ')[0]} &rarr;
          </button>
        </div>
        <div class="split-branch">
          <div style="display:flex;align-items:center;gap:0.65rem;">
            ${rightNode ? renderTaxonThumbHtml(rightNode, state, 'split') : ''}
            <h3 style="color:var(--accent-amber);font-size:0.98rem;">👉 ${activeSplit.rightBranch.label}</h3>
          </div>
          <ul style="padding-left:1.1rem;font-size:0.8rem;line-height:1.5;margin-top:0.45rem;">
            ${activeSplit.rightBranch.keySynapomorphies.map((t) => `<li>${t}</li>`).join('')}
          </ul>
          <p style="font-size:0.78rem;margin-top:0.55rem;"><strong>Key Examples:</strong> ${activeSplit.rightBranch.representativeTaxa.join(', ')}</p>
          <p style="font-size:0.78rem;margin-top:0.3rem;color:var(--accent-emerald);"><strong>Living Descendants:</strong> ${activeSplit.rightBranch.livingDescendants}</p>
          <button class="action-pill" style="margin-top:0.6rem;" data-select-clade="${activeSplit.rightBranch.cladeId}">
            🔭 Zoom Into ${activeSplit.rightBranch.label.split(' ')[0]} &rarr;
          </button>
        </div>
      </div>
    </div>
  `;
}
