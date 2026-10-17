import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import { getAncestorChain, matchesTimeAndQueryFilters } from '../domain/phylogeny.ts';
import type { CladeNode, ExplorerState, TaxonomicRank } from '../types/lineage.ts';
import { TaxonThumb } from './TaxonThumb.tsx';

export interface LevelMatrixStageProps {
  focal: CladeNode;
  state: ExplorerState;
  onSelectClade: (cladeId: string) => void;
}

const RANK_COLUMNS: { title: string; ranks: TaxonomicRank[] }[] = [
  { title: '1. Root, Domain & Kingdom', ranks: ['root', 'domain', 'kingdom'] },
  { title: '2. Phylum, Subphylum & Class', ranks: ['phylum', 'subphylum', 'superclass', 'class'] },
  {
    title: '3. Major Clades & Orders',
    ranks: ['clade', 'superorder', 'order', 'suborder', 'infraorder'],
  },
  {
    title: '4. Superfamily, Family & Subfamily',
    ranks: ['superfamily', 'family', 'subfamily', 'tribe'],
  },
  { title: '5. Genus & Species Level', ranks: ['genus', 'species'] },
];

export function LevelMatrixStage({ focal, state, onSelectClade }: LevelMatrixStageProps) {
  const matchingNodes = Object.values(CANONICAL_CLADES).filter((n) =>
    matchesTimeAndQueryFilters(n, state),
  );
  const ancestorIds = new Set(getAncestorChain(focal.id).map((a) => a.id));

  return (
    <>
      <div>
        <h2 style={{ fontSize: '1.05rem' }}>
          🪟 Taxonomic Level Matrix &mdash; Showing {matchingNodes.length} Lineages Matching Active
          Time, Level &amp; Name Filters
        </h2>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
          Nodes in <strong style={{ color: 'var(--accent-cyan)' }}>cyan</strong> belong to the
          direct ancestor/descendant chain of{' '}
          <strong>
            <em>{focal.scientificName}</em>
          </strong>
          . Click any card to focus and inspect its ancestors and descendants.
        </p>
      </div>
      <div className="rank-columns">
        {RANK_COLUMNS.map((col) => {
          const items = matchingNodes.filter((n) => col.ranks.includes(n.rank));
          return (
            <div key={col.title} className="rank-column">
              <div className="zone-title" style={{ color: 'var(--accent-cyan)' }}>
                <span>{col.title}</span>
                <span className="badge">{items.length}</span>
              </div>
              {items.length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  No taxa in this level for current filter
                </div>
              ) : (
                items.map((n) => {
                  const isSelected = n.id === focal.id;
                  const isInChain = ancestorIds.has(n.id);
                  return (
                    <div
                      key={n.id}
                      className={`clade-card ${isSelected ? 'selected' : ''}`}
                      data-select-clade={n.id}
                      style={
                        isInChain && !isSelected
                          ? { borderColor: 'rgba(56,189,248,0.55)' }
                          : undefined
                      }
                      onClick={() => onSelectClade(n.id)}
                    >
                      <div className="clade-card-row">
                        <TaxonThumb node={n} ctx={state} variant="tile" />
                        <div className="clade-card-body">
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.3rem',
                            }}
                          >
                            <strong>
                              <em>{n.scientificName}</em>
                            </strong>
                            <span className="badge">{n.rank}</span>
                          </div>
                          <div
                            style={{
                              fontSize: '0.74rem',
                              color: 'var(--text-muted)',
                              marginTop: '0.15rem',
                            }}
                          >
                            {n.commonName}
                          </div>
                          <div className="badge-row">
                            <span
                              className="badge"
                              style={{
                                background: `${n.stratigraphy.icsColorHex}33`,
                                color: n.stratigraphy.icsColorHex,
                              }}
                            >
                              {n.stratigraphy.earlyAgeMa}–{n.stratigraphy.lateAgeMa} Ma (
                              {n.stratigraphy.period})
                            </span>
                            {n.extinct ? (
                              <span className="badge" style={{ color: 'var(--accent-rose)' }}>
                                † Extinct
                              </span>
                            ) : (
                              <span className="badge" style={{ color: 'var(--accent-emerald)' }}>
                                ● Extant
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
