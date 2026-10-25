import { Fragment, useEffect, useState } from 'react';
import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import {
  computeMrca,
  getAllDescendants,
  getAncestorChain,
  getNearNeighbors,
} from '../domain/phylogeny.ts';
import {
  type OtolMrcaResult,
  fetchOtolSyntheticMrca,
} from '../services/scientificApiClient.ts';
import type { CladeNode, ExplorerState } from '../types/lineage.ts';
import { TaxonThumb } from './TaxonThumb.tsx';

export interface LineageZoomStageProps {
  focal: CladeNode;
  state: ExplorerState;
  onSelectClade: (cladeId: string) => void;
  onChangeCompareClade: (compareId: string) => void;
}

export function LineageZoomStage({
  focal,
  state,
  onSelectClade,
  onChangeCompareClade,
}: LineageZoomStageProps) {
  const [otolMrca, setOtolMrca] = useState<OtolMrcaResult | null>(null);
  const [otolLoading, setOtolLoading] = useState(false);

  const ancestors = getAncestorChain(focal.id);
  const directAncestors = ancestors.slice(0, -1);
  const immediateParent = directAncestors[directAncestors.length - 1] ?? null;
  const { immediateSisters, nearCousins } = getNearNeighbors(focal);
  const descendants = getAllDescendants(focal.id);
  const firstChild = focal.childIds[0] ? CANONICAL_CLADES[focal.childIds[0]] : null;

  const compareTarget =
    CANONICAL_CLADES[state.compareCladeId] ?? CANONICAL_CLADES['species_homo_sapiens'];
  const mrcaNode = computeMrca(focal.id, compareTarget.id);

  useEffect(() => {
    setOtolMrca(null);
  }, [focal.id, compareTarget.id]);

  const svgParentName = immediateParent ? immediateParent.scientificName : 'Origin of Life';
  const svgSisters = immediateSisters.slice(0, 3);
  const svgChildren = focal.childIds
    .map((id) => CANONICAL_CLADES[id])
    .filter((c): c is CladeNode => Boolean(c))
    .slice(0, 4);

  return (
    <>
      <div className="zoom-control-strip">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="action-pill"
            disabled={!immediateParent}
            style={!immediateParent ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
            data-select-clade={immediateParent?.id}
            onClick={() => {
              if (immediateParent) onSelectClade(immediateParent.id);
            }}
          >
            🔍&minus; Zoom Out 1 Level{' '}
            {immediateParent
              ? `(to ${immediateParent.rank.toUpperCase()}: ${immediateParent.scientificName})`
              : '(At Root LUCA)'}
          </button>
          <span className="badge" style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}>
            Current Level: {focal.rank.toUpperCase()} &bull; {focal.scientificName}
          </span>
          <button
            type="button"
            className="action-pill"
            disabled={!firstChild}
            style={!firstChild ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
            data-select-clade={firstChild?.id}
            onClick={() => {
              if (firstChild) onSelectClade(firstChild.id);
            }}
          >
            🔍+ Zoom In 1 Level{' '}
            {firstChild
              ? `(to ${firstChild.rank.toUpperCase()}: ${firstChild.scientificName})`
              : '(At Terminal Species Tip)'}
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Jump Up Ancestor Chain:
          </span>
          {ancestors.map((a, idx) => (
            <Fragment key={a.id}>
              {idx > 0 && <span style={{ color: 'var(--text-muted)' }}>&rarr;</span>}
              <button
                type="button"
                className={`crumb-chip ${a.id === focal.id ? 'active' : ''}`}
                data-select-clade={a.id}
                title={`${a.rank}: ${a.commonName}`}
                onClick={() => onSelectClade(a.id)}
              >
                {a.scientificName.split(' ')[0]}{' '}
                <span style={{ opacity: 0.65, fontSize: '0.68rem' }}>({a.rank})</span>
              </button>
            </Fragment>
          ))}
        </div>
      </div>

      {/* MRCA DIVERGENCE COMPARATOR BAR */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.6rem',
          flexWrap: 'wrap',
          background: 'var(--bg-primary)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '9px',
          padding: '0.48rem 0.85rem',
          fontSize: '0.79rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <strong style={{ color: 'var(--accent-emerald)' }}>🧬 MRCA Common Ancestor Finder:</strong>
          <span>
            Compare{' '}
            <strong>
              <em>{focal.scientificName}</em>
            </strong>{' '}
            against:
          </span>
          <select
            id="select-mrca-compare"
            className="select-pill"
            style={{ width: 'auto' }}
            value={compareTarget.id}
            onChange={(e) => onChangeCompareClade(e.target.value)}
          >
            {Object.values(CANONICAL_CLADES).map((c) => (
              <option key={c.id} value={c.id}>
                {c.scientificName} ({c.commonName.slice(0, 36)})
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {mrcaNode ? (
            <>
              <span>Shared Common Ancestor:</span>
              <button
                type="button"
                className="crumb-chip active"
                data-select-clade={mrcaNode.id}
                onClick={() => onSelectClade(mrcaNode.id)}
              >
                <strong>{mrcaNode.scientificName}</strong> ({mrcaNode.rank}, ~
                {mrcaNode.stratigraphy.earlyAgeMa} Ma)
              </button>
            </>
          ) : (
            <span>Traces to LUCA (~4,200 Ma)</span>
          )}
          {otolMrca ? (
            <button
              type="button"
              className="crumb-chip"
              style={{ borderColor: 'var(--accent-emerald)', color: 'var(--accent-emerald)' }}
              title="Verified via Open Tree of Life v3 Synthetic Tree"
              onClick={() => {
                if (otolMrca.matchedLocalCladeId) {
                  onSelectClade(otolMrca.matchedLocalCladeId);
                }
              }}
            >
              🌳 OTOL v3 MRCA: <strong>{otolMrca.mrcaName}</strong> ({otolMrca.mrcaRank}
              {otolMrca.ottId ? `, ott${otolMrca.ottId}` : ''})
            </button>
          ) : (
            <button
              type="button"
              className="action-pill"
              id="btn-verify-otol-mrca"
              disabled={otolLoading}
              title="Query Open Tree of Life v3 (api.opentreeoflife.org) synthetic tree for MRCA"
              onClick={() => {
                setOtolLoading(true);
                void fetchOtolSyntheticMrca(focal, compareTarget)
                  .then((res) => {
                    if (res) setOtolMrca(res);
                  })
                  .catch(() => {
                    // Offline fallback: canonical MRCA remains displayed
                  })
                  .finally(() => {
                    setOtolLoading(false);
                  });
              }}
            >
              {otolLoading ? '⏳ Querying OTOL v3...' : '🌐 Verify OTOL v3'}
            </button>
          )}
        </div>
      </div>

      <div className="lineage-three-zones">
        {/* ZONE 1: DIRECT ANCESTOR LINEAGE */}
        <section className="zone-panel">
          <div className="zone-title" style={{ color: 'var(--accent-violet)' }}>
            <span>⬆️ 1. Direct Ancestors ({directAncestors.length} Steps from LUCA)</span>
            <span className="badge" style={{ color: 'var(--accent-violet)' }}>
              4,200 Ma &rarr; {focal.stratigraphy.earlyAgeMa} Ma
            </span>
          </div>
          {directAncestors.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '0.5rem' }}>
              <strong>LUCA</strong> is the root of all cellular life (~4,200 Ma). Select any
              descendant on the right to trace its ancestor path!
            </div>
          ) : (
            directAncestors.map((anc, idx) => (
              <div
                key={anc.id}
                className="clade-card"
                data-select-clade={anc.id}
                style={{ borderLeft: `3px solid ${anc.stratigraphy.icsColorHex}` }}
                onClick={() => onSelectClade(anc.id)}
              >
                <div className="clade-card-row">
                  <TaxonThumb node={anc} ctx={state} variant="tile" />
                  <div className="clade-card-body">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.4rem',
                      }}
                    >
                      <span style={{ fontSize: '0.82rem' }}>
                        <strong>
                          {idx + 1}. {anc.scientificName}
                        </strong>
                      </span>
                      <span className="badge">{anc.rank}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.15rem',
                      }}
                    >
                      {anc.commonName} &bull; {anc.stratigraphy.earlyAgeMa}–
                      {anc.stratigraphy.lateAgeMa} Ma
                    </div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        color: 'var(--accent-cyan)',
                        marginTop: '0.22rem',
                      }}
                    >
                      🧬 {anc.diagnosticTraits[0] ?? ''}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        {/* ZONE 2: FOCAL TAXON & NEAR NEIGHBORS */}
        <section className="zone-panel">
          <div className="zone-title" style={{ color: 'var(--accent-cyan)' }}>
            <span>🎯 2. Selected Taxon &amp; Near Neighbors (Sister Lineages &amp; Cousins)</span>
            <span className="badge">{focal.stratigraphy.period}</span>
          </div>

          <div className="focal-hero-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              <TaxonThumb node={focal} ctx={state} variant="hero" />
              <div style={{ flex: 1, minWidth: '170px' }}>
                <span
                  className="badge"
                  style={{ background: 'var(--accent-cyan)', color: '#090d16' }}
                >
                  SELECTED {focal.rank.toUpperCase()}
                </span>
                <h2 style={{ fontSize: '1.25rem', marginTop: '0.25rem' }}>
                  <em>{focal.scientificName}</em>
                </h2>
                <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  {focal.commonName}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span
                  className="badge"
                  style={{
                    background: `${focal.stratigraphy.icsColorHex}33`,
                    color: focal.stratigraphy.icsColorHex,
                    fontSize: '0.78rem',
                  }}
                >
                  {focal.stratigraphy.earlyAgeMa}–{focal.stratigraphy.lateAgeMa} Ma (
                  {focal.stratigraphy.period})
                </span>
                <div
                  style={{
                    fontSize: '0.74rem',
                    marginTop: '0.25rem',
                    color: focal.extinct ? 'var(--accent-rose)' : 'var(--accent-emerald)',
                  }}
                >
                  {focal.extinct ? '† Extinct Lineage' : '● Living / Extant Lineage'} &bull; Diet:{' '}
                  {focal.diet}
                </div>
              </div>
            </div>

            <div
              style={{
                fontSize: '0.8rem',
                lineHeight: 1.45,
                background: 'rgba(0,0,0,0.28)',
                padding: '0.55rem 0.7rem',
                borderRadius: '7px',
              }}
            >
              <strong>Diagnostic Evolutionary Traits:</strong>
              <ul style={{ paddingLeft: '1.1rem', marginTop: '0.2rem' }}>
                {focal.diagnosticTraits.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              <strong>🌍 Earth Geography ({focal.stratigraphy.stage}):</strong>{' '}
              {focal.paleogeographySummary}
            </div>
          </div>

          <div
            style={{
              background: '#08111f',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              padding: '0.55rem',
            }}
          >
            <div
              style={{
                fontSize: '0.7rem',
                color: 'var(--text-muted)',
                marginBottom: '0.3rem',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Local Cladogram Slice (Click Any Parent, Sister, or Child Node to Focus)
            </div>
            <svg viewBox="0 0 540 145" style={{ width: '100%', height: 'auto' }}>
              <g
                style={{ cursor: immediateParent ? 'pointer' : 'default' }}
                role={immediateParent ? 'button' : undefined}
                tabIndex={immediateParent ? 0 : undefined}
                onClick={() => {
                  if (immediateParent) onSelectClade(immediateParent.id);
                }}
                onKeyDown={(e) => {
                  if (immediateParent && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectClade(immediateParent.id);
                  }
                }}
              >
                <title>
                  {immediateParent
                    ? `Zoom out to parent ${immediateParent.scientificName} (${immediateParent.rank})`
                    : 'At root of tree (LUCA)'}
                </title>
                <rect
                  x="8"
                  y="55"
                  width="125"
                  height="34"
                  rx="6"
                  fill="#192338"
                  stroke="#a78bfa"
                  strokeWidth="1.5"
                />
                <text x="16" y="70" fill="#a78bfa" fontSize="9" fontWeight="700">
                  PARENT
                </text>
                <text x="16" y="82" fill="#f1f5f9" fontSize="10">
                  {svgParentName.slice(0, 18)}
                </text>
              </g>

              <line x1="133" y1="72" x2="175" y2="72" stroke="#38bdf8" strokeWidth="2" />
              <line x1="175" y1="26" x2="175" y2="118" stroke="#38bdf8" strokeWidth="1.5" />
              <line x1="175" y1="42" x2="205" y2="42" stroke="#38bdf8" strokeWidth="2" />

              <rect
                x="205"
                y="22"
                width="145"
                height="40"
                rx="6"
                fill="#17253b"
                stroke="#38bdf8"
                strokeWidth="2"
              />
              <text x="213" y="37" fill="#38bdf8" fontSize="9" fontWeight="700">
                FOCAL ({focal.rank.toUpperCase()})
              </text>
              <text x="213" y="51" fill="#ffffff" fontSize="10" fontWeight="700">
                {focal.scientificName.slice(0, 20)}
              </text>

              {svgSisters.length === 0 ? (
                <text x="205" y="102" fill="#94a3b8" fontSize="10">
                  Monotypic / No direct sister at this node
                </text>
              ) : (
                svgSisters.map((sis, i) => (
                  <g
                    key={sis.id}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectClade(sis.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectClade(sis.id);
                      }
                    }}
                  >
                    <title>{`Focus sister lineage ${sis.scientificName} (${sis.commonName})`}</title>
                    <line
                      x1="175"
                      y1={88 + i * 28}
                      x2="205"
                      y2={88 + i * 28}
                      stroke="#34d399"
                      strokeWidth="1.5"
                    />
                    <rect
                      x="205"
                      y={74 + i * 28}
                      width="145"
                      height="24"
                      rx="5"
                      fill="#192338"
                      stroke="#34d399"
                      strokeWidth="1"
                    />
                    <text x="213" y={90 + i * 28} fill="#34d399" fontSize="9.5">
                      Sister: {sis.scientificName.slice(0, 17)}
                    </text>
                  </g>
                ))
              )}

              {svgChildren.length > 0 ? (
                svgChildren.map((ch, i) => (
                  <g
                    key={ch.id}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectClade(ch.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectClade(ch.id);
                      }
                    }}
                  >
                    <title>{`Zoom in to child ${ch.scientificName} (${ch.commonName})`}</title>
                    <line
                      x1="350"
                      y1="42"
                      x2="395"
                      y2={24 + i * 30}
                      stroke="#fbbf24"
                      strokeWidth="1.5"
                    />
                    <rect
                      x="395"
                      y={12 + i * 30}
                      width="135"
                      height="24"
                      rx="5"
                      fill="#192338"
                      stroke="#fbbf24"
                      strokeWidth="1"
                    />
                    <text x="402" y={28 + i * 30} fill="#fbbf24" fontSize="9.5">
                      &rarr; {ch.scientificName.slice(0, 18)}
                    </text>
                  </g>
                ))
              ) : (
                <text x="372" y="45" fill="#94a3b8" fontSize="9.5">
                  (Terminal Species Tip)
                </text>
              )}
            </svg>
          </div>

          <div>
            <div
              style={{
                fontSize: '0.76rem',
                fontWeight: 700,
                color: 'var(--accent-emerald)',
                marginBottom: '0.35rem',
              }}
            >
              ↔️ Immediate Sister Lineages (Same Parent:{' '}
              {immediateParent ? immediateParent.scientificName : 'Root'})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {immediateSisters.length === 0 ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  No sibling branches recorded directly under the same parent node; see Near Cousins
                  below.
                </div>
              ) : (
                immediateSisters.map((sis) => (
                  <div
                    key={sis.id}
                    className="clade-card"
                    data-select-clade={sis.id}
                    style={{ borderLeft: '3px solid var(--accent-emerald)' }}
                    onClick={() => onSelectClade(sis.id)}
                  >
                    <div className="clade-card-row">
                      <TaxonThumb node={sis} ctx={state} variant="tile" />
                      <div className="clade-card-body">
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <strong>
                            <em>{sis.scientificName}</em>
                          </strong>
                          <span className="badge" style={{ color: 'var(--accent-emerald)' }}>
                            Sister {sis.rank} ({sis.stratigraphy.earlyAgeMa}–
                            {sis.stratigraphy.lateAgeMa} Ma)
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: '0.76rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.15rem',
                          }}
                        >
                          {sis.commonName}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: '0.76rem',
                fontWeight: 700,
                color: 'var(--accent-amber)',
                marginBottom: '0.35rem',
              }}
            >
              🌿 Near Neighbor Cousins (Adjacent Genera, Subfamilies &amp; Sister Clades)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {nearCousins.length === 0 ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Select any genus, species, or family to inspect its cousin branches.
                </div>
              ) : (
                nearCousins.slice(0, 8).map((c) => (
                  <div
                    key={c.node.id}
                    className="clade-card"
                    data-select-clade={c.node.id}
                    style={{ borderLeft: '3px solid var(--accent-amber)' }}
                    onClick={() => onSelectClade(c.node.id)}
                  >
                    <div className="clade-card-row">
                      <TaxonThumb node={c.node} ctx={state} variant="tile" />
                      <div className="clade-card-body">
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.4rem',
                          }}
                        >
                          <strong>
                            <em>{c.node.scientificName}</em>
                          </strong>
                          <span className="badge" style={{ color: 'var(--accent-amber)' }}>
                            {c.relationLabel}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.15rem',
                          }}
                        >
                          {c.node.commonName} ({c.node.stratigraphy.earlyAgeMa}–
                          {c.node.stratigraphy.lateAgeMa} Ma)
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* ZONE 3: DESCENDANTS & DOWNSTREAM RADIATION */}
        <section className="zone-panel">
          <div className="zone-title" style={{ color: 'var(--accent-amber)' }}>
            <span>⬇️ 3. Descendants &amp; Radiating Subtree ({descendants.length})</span>
            <span className="badge" style={{ color: 'var(--accent-amber)' }}>
              Downstream Lineages
            </span>
          </div>
          {descendants.length === 0 ? (
            <div
              style={{
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
                lineHeight: 1.5,
                padding: '0.4rem',
              }}
            >
              <p>
                <strong>
                  <em>{focal.scientificName}</em>
                </strong>{' '}
                is a terminal <strong>{focal.rank}</strong> tip in this view
                {focal.extinct ? (
                  <>
                    {' '}
                    that went extinct at <strong>{focal.stratigraphy.lateAgeMa} Ma</strong>.
                  </>
                ) : (
                  <>
                    {' '}
                    that is <strong>alive today (0 Ma)</strong>.
                  </>
                )}
              </p>
              {immediateParent && (
                <button
                  type="button"
                  className="action-pill"
                  style={{ marginTop: '0.6rem', width: '100%' }}
                  data-select-clade={immediateParent.id}
                  onClick={() => onSelectClade(immediateParent.id)}
                >
                  🔍&minus; Zoom Out to {immediateParent.scientificName} ({immediateParent.rank})
                  to See Sibling &amp; Cousin Descendants
                </button>
              )}
            </div>
          ) : (
            descendants.map(({ node: desc, depth }) => (
              <div
                key={desc.id}
                className="clade-card"
                data-select-clade={desc.id}
                style={{
                  marginLeft: `${Math.min(depth - 1, 4) * 0.65}rem`,
                  borderLeft: `3px solid ${desc.stratigraphy.icsColorHex}`,
                }}
                onClick={() => onSelectClade(desc.id)}
              >
                <div className="clade-card-row">
                  <TaxonThumb node={desc} ctx={state} variant="tile" />
                  <div className="clade-card-body">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.35rem',
                      }}
                    >
                      <span style={{ fontSize: '0.82rem' }}>
                        <span style={{ color: 'var(--accent-amber)' }}>&rdsh;</span>{' '}
                        <strong>
                          <em>{desc.scientificName}</em>
                        </strong>
                      </span>
                      <span className="badge">{desc.rank}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.74rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.15rem',
                      }}
                    >
                      {desc.commonName} &bull; {desc.stratigraphy.earlyAgeMa}–
                      {desc.stratigraphy.lateAgeMa} Ma
                      {!desc.extinct && (
                        <strong style={{ color: 'var(--accent-emerald)' }}>
                          {' '}
                          &bull; Living Descendant
                        </strong>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
