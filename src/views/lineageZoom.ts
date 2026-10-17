import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import {
  computeMrca,
  getAllDescendants,
  getAncestorChain,
  getNearNeighbors,
} from '../domain/phylogeny.ts';
import type { CladeNode, ExplorerState } from '../types/lineage.ts';
import { renderTaxonThumbHtml } from './taxonThumb.ts';

export function renderLineageZoomStage(focal: CladeNode, state: ExplorerState): string {
  const ancestors = getAncestorChain(focal.id);
  const directAncestors = ancestors.slice(0, -1);
  const immediateParent = directAncestors[directAncestors.length - 1] ?? null;
  const { immediateSisters, nearCousins } = getNearNeighbors(focal);
  const descendants = getAllDescendants(focal.id);
  const firstChild = focal.childIds[0] ? CANONICAL_CLADES[focal.childIds[0]] : null;

  const compareTarget =
    CANONICAL_CLADES[state.compareCladeId] ?? CANONICAL_CLADES['species_homo_sapiens'];
  const mrcaNode = computeMrca(focal.id, compareTarget.id);

  const svgParentName = immediateParent ? immediateParent.scientificName : 'Origin of Life';
  const svgSisters = immediateSisters.slice(0, 3);
  const svgChildren = focal.childIds
    .map((id) => CANONICAL_CLADES[id])
    .filter((c): c is CladeNode => Boolean(c))
    .slice(0, 4);

  return `
    <div class="zoom-control-strip">
      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
        <button
          class="action-pill"
          ${immediateParent ? `data-select-clade="${immediateParent.id}"` : 'disabled style="opacity:0.4;cursor:not-allowed;"'}
        >
          🔍&minus; Zoom Out 1 Level ${immediateParent ? `(to ${immediateParent.rank.toUpperCase()}: ${immediateParent.scientificName})` : '(At Root LUCA)'}
        </button>
        <span class="badge" style="font-size:0.78rem;padding:0.25rem 0.6rem;">
          Current Level: ${focal.rank.toUpperCase()} &bull; ${focal.scientificName}
        </span>
        <button
          class="action-pill"
          ${firstChild ? `data-select-clade="${firstChild.id}"` : 'disabled style="opacity:0.4;cursor:not-allowed;"'}
        >
          🔍+ Zoom In 1 Level ${firstChild ? `(to ${firstChild.rank.toUpperCase()}: ${firstChild.scientificName})` : '(At Terminal Species Tip)'}
        </button>
      </div>
      <div style="display:flex;align-items:center;gap:0.35rem;flex-wrap:wrap;">
        <span style="font-size:0.75rem;color:var(--text-muted);">Jump Up Ancestor Chain:</span>
        ${ancestors
          .map(
            (a) => `
              <button class="crumb-chip ${a.id === focal.id ? 'active' : ''}" data-select-clade="${a.id}" title="${a.rank}: ${a.commonName}">
                ${a.scientificName.split(' ')[0]} <span style="opacity:0.65;font-size:0.68rem;">(${a.rank})</span>
              </button>
            `,
          )
          .join('<span style="color:var(--text-muted);">&rarr;</span>')}
      </div>
    </div>

    <!-- MRCA DIVERGENCE COMPARATOR BAR -->
    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:9px;padding:0.48rem 0.85rem;font-size:0.79rem;">
      <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
        <strong style="color:var(--accent-emerald);">🧬 MRCA Common Ancestor Finder:</strong>
        <span>Compare <strong><em>${focal.scientificName}</em></strong> against:</span>
        <select id="select-mrca-compare" class="select-pill" style="width:auto;">
          ${Object.values(CANONICAL_CLADES)
            .map(
              (c) => `
                <option value="${c.id}" ${c.id === compareTarget.id ? 'selected' : ''}>
                  ${c.scientificName} (${c.commonName.slice(0, 36)})
                </option>
              `,
            )
            .join('')}
        </select>
      </div>
      <div>
        ${
          mrcaNode
            ? `Shared Common Ancestor: <button class="crumb-chip active" data-select-clade="${mrcaNode.id}"><strong>${mrcaNode.scientificName}</strong> (${mrcaNode.rank}, ~${mrcaNode.stratigraphy.earlyAgeMa} Ma)</button>`
            : 'Traces to LUCA (~4,200 Ma)'
        }
      </div>
    </div>

    <div class="lineage-three-zones">
      <!-- ZONE 1: DIRECT ANCESTOR LINEAGE -->
      <section class="zone-panel">
        <div class="zone-title" style="color:var(--accent-violet);">
          <span>⬆️ 1. Direct Ancestors (${directAncestors.length} Steps from LUCA)</span>
          <span class="badge" style="color:var(--accent-violet);">4,200 Ma &rarr; ${focal.stratigraphy.earlyAgeMa} Ma</span>
        </div>
        ${
          directAncestors.length === 0
            ? `<div style="font-size:0.8rem;color:var(--text-muted);padding:0.5rem;">
                <strong>LUCA</strong> is the root of all cellular life (~4,200 Ma). Select any descendant on the right to trace its ancestor path!
               </div>`
            : directAncestors
                .map(
                  (anc, idx) => `
                    <div class="clade-card" data-select-clade="${anc.id}" style="border-left:3px solid ${anc.stratigraphy.icsColorHex};">
                      <div class="clade-card-row">
                        ${renderTaxonThumbHtml(anc, state, 'tile')}
                        <div class="clade-card-body">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                            <span style="font-size:0.82rem;"><strong>${idx + 1}. ${anc.scientificName}</strong></span>
                            <span class="badge">${anc.rank}</span>
                          </div>
                          <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">
                            ${anc.commonName} &bull; ${anc.stratigraphy.earlyAgeMa}–${anc.stratigraphy.lateAgeMa} Ma
                          </div>
                          <div style="font-size:0.72rem;color:var(--accent-cyan);margin-top:0.22rem;">
                            🧬 ${anc.diagnosticTraits[0] ?? ''}
                          </div>
                        </div>
                      </div>
                    </div>
                  `,
                )
                .join('')
        }
      </section>

      <!-- ZONE 2: FOCAL TAXON & NEAR NEIGHBORS -->
      <section class="zone-panel">
        <div class="zone-title" style="color:var(--accent-cyan);">
          <span>🎯 2. Selected Taxon &amp; Near Neighbors (Sister Lineages &amp; Cousins)</span>
          <span class="badge">${focal.stratigraphy.period}</span>
        </div>

        <div class="focal-hero-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">
            ${renderTaxonThumbHtml(focal, state, 'hero')}
            <div style="flex:1;min-width:170px;">
              <span class="badge" style="background:var(--accent-cyan);color:#090d16;">SELECTED ${focal.rank.toUpperCase()}</span>
              <h2 style="font-size:1.25rem;margin-top:0.25rem;"><em>${focal.scientificName}</em></h2>
              <div style="font-size:0.86rem;color:var(--text-muted);">${focal.commonName}</div>
            </div>
            <div style="text-align:right;">
              <span class="badge" style="background:${focal.stratigraphy.icsColorHex}33;color:${focal.stratigraphy.icsColorHex};font-size:0.78rem;">
                ${focal.stratigraphy.earlyAgeMa}–${focal.stratigraphy.lateAgeMa} Ma (${focal.stratigraphy.period})
              </span>
              <div style="font-size:0.74rem;margin-top:0.25rem;color:${focal.extinct ? 'var(--accent-rose)' : 'var(--accent-emerald)'};">
                ${focal.extinct ? '† Extinct Lineage' : '● Living / Extant Lineage'} &bull; Diet: ${focal.diet}
              </div>
            </div>
          </div>

          <div style="font-size:0.8rem;line-height:1.45;background:rgba(0,0,0,0.28);padding:0.55rem 0.7rem;border-radius:7px;">
            <strong>Diagnostic Evolutionary Traits:</strong>
            <ul style="padding-left:1.1rem;margin-top:0.2rem;">
              ${focal.diagnosticTraits.map((t) => `<li>${t}</li>`).join('')}
            </ul>
          </div>

          <div style="font-size:0.78rem;color:var(--text-muted);">
            <strong>🌍 Earth Geography (${focal.stratigraphy.stage}):</strong> ${focal.paleogeographySummary}
          </div>
        </div>

        <div style="background:#08111f;border:1px solid var(--border-subtle);border-radius:8px;padding:0.55rem;">
          <div style="font-size:0.7rem;color:var(--text-muted);margin-bottom:0.3rem;text-transform:uppercase;letter-spacing:0.05em;">
            Local Cladogram Slice (Parent &rarr; Focal + Sister Lineages &rarr; Immediate Children)
          </div>
          <svg viewBox="0 0 540 145" style="width:100%;height:auto;">
            <rect x="8" y="55" width="125" height="34" rx="6" fill="#192338" stroke="#a78bfa" stroke-width="1.5" />
            <text x="16" y="70" fill="#a78bfa" font-size="9" font-weight="700">PARENT</text>
            <text x="16" y="82" fill="#f1f5f9" font-size="10">${svgParentName.slice(0, 18)}</text>

            <line x1="133" y1="72" x2="175" y2="72" stroke="#38bdf8" stroke-width="2" />
            <line x1="175" y1="26" x2="175" y2="118" stroke="#38bdf8" stroke-width="1.5" />
            <line x1="175" y1="42" x2="205" y2="42" stroke="#38bdf8" stroke-width="2" />

            <rect x="205" y="22" width="145" height="40" rx="6" fill="#17253b" stroke="#38bdf8" stroke-width="2" />
            <text x="213" y="37" fill="#38bdf8" font-size="9" font-weight="700">FOCAL (${focal.rank.toUpperCase()})</text>
            <text x="213" y="51" fill="#ffffff" font-size="10" font-weight="700">${focal.scientificName.slice(0, 20)}</text>

            ${
              svgSisters.length === 0
                ? `<text x="205" y="102" fill="#94a3b8" font-size="10">Monotypic / No direct sister at this node</text>`
                : svgSisters
                    .map(
                      (sis, i) => `
                        <line x1="175" y1="${88 + i * 28}" x2="205" y2="${88 + i * 28}" stroke="#34d399" stroke-width="1.5" />
                        <rect x="205" y="${74 + i * 28}" width="145" height="24" rx="5" fill="#192338" stroke="#34d399" stroke-width="1" />
                        <text x="213" y="${90 + i * 28}" fill="#34d399" font-size="9.5">Sister: ${sis.scientificName.slice(0, 17)}</text>
                      `,
                    )
                    .join('')
            }

            ${
              svgChildren.length > 0
                ? svgChildren
                    .map(
                      (ch, i) => `
                        <line x1="350" y1="42" x2="395" y2="${24 + i * 30}" stroke="#fbbf24" stroke-width="1.5" />
                        <rect x="395" y="${12 + i * 30}" width="135" height="24" rx="5" fill="#192338" stroke="#fbbf24" stroke-width="1" />
                        <text x="402" y="${28 + i * 30}" fill="#fbbf24" font-size="9.5">&rarr; ${ch.scientificName.slice(0, 18)}</text>
                      `,
                    )
                    .join('')
                : `<text x="372" y="45" fill="#94a3b8" font-size="9.5">(Terminal Species Tip)</text>`
            }
          </svg>
        </div>

        <div>
          <div style="font-size:0.76rem;font-weight:700;color:var(--accent-emerald);margin-bottom:0.35rem;">
            ↔️ Immediate Sister Lineages (Same Parent: ${immediateParent ? immediateParent.scientificName : 'Root'})
          </div>
          <div style="display:flex;flex-direction:column;gap:0.4rem;">
            ${
              immediateSisters.length === 0
                ? `<div style="font-size:0.78rem;color:var(--text-muted);">No sibling branches recorded directly under the same parent node; see Near Cousins below.</div>`
                : immediateSisters
                    .map(
                      (sis) => `
                        <div class="clade-card" data-select-clade="${sis.id}" style="border-left:3px solid var(--accent-emerald);">
                          <div class="clade-card-row">
                            ${renderTaxonThumbHtml(sis, state, 'tile')}
                            <div class="clade-card-body">
                              <div style="display:flex;justify-content:space-between;align-items:center;">
                                <strong><em>${sis.scientificName}</em></strong>
                                <span class="badge" style="color:var(--accent-emerald);">Sister ${sis.rank} (${sis.stratigraphy.earlyAgeMa}–${sis.stratigraphy.lateAgeMa} Ma)</span>
                              </div>
                              <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">${sis.commonName}</div>
                            </div>
                          </div>
                        </div>
                      `,
                    )
                    .join('')
            }
          </div>
        </div>

        <div>
          <div style="font-size:0.76rem;font-weight:700;color:var(--accent-amber);margin-bottom:0.35rem;">
            🌿 Near Neighbor Cousins (Adjacent Genera, Subfamilies &amp; Sister Clades)
          </div>
          <div style="display:flex;flex-direction:column;gap:0.4rem;">
            ${
              nearCousins.length === 0
                ? `<div style="font-size:0.78rem;color:var(--text-muted);">Select any genus, species, or family to inspect its cousin branches.</div>`
                : nearCousins
                    .slice(0, 8)
                    .map(
                      (c) => `
                        <div class="clade-card" data-select-clade="${c.node.id}" style="border-left:3px solid var(--accent-amber);">
                          <div class="clade-card-row">
                            ${renderTaxonThumbHtml(c.node, state, 'tile')}
                            <div class="clade-card-body">
                              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                                <strong><em>${c.node.scientificName}</em></strong>
                                <span class="badge" style="color:var(--accent-amber);">${c.relationLabel}</span>
                              </div>
                              <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">
                                ${c.node.commonName} (${c.node.stratigraphy.earlyAgeMa}–${c.node.stratigraphy.lateAgeMa} Ma)
                              </div>
                            </div>
                          </div>
                        </div>
                      `,
                    )
                    .join('')
            }
          </div>
        </div>
      </section>

      <!-- ZONE 3: DESCENDANTS & DOWNSTREAM RADIATION -->
      <section class="zone-panel">
        <div class="zone-title" style="color:var(--accent-amber);">
          <span>⬇️ 3. Descendants &amp; Radiating Subtree (${descendants.length})</span>
          <span class="badge" style="color:var(--accent-amber);">Downstream Lineages</span>
        </div>
        ${
          descendants.length === 0
            ? `<div style="font-size:0.8rem;color:var(--text-muted);line-height:1.5;padding:0.4rem;">
                <p><strong><em>${focal.scientificName}</em></strong> is a terminal <strong>${focal.rank}</strong> tip in this view${
                  focal.extinct
                    ? ` that went extinct at <strong>${focal.stratigraphy.lateAgeMa} Ma</strong>.`
                    : ` that is <strong>alive today (0 Ma)</strong>.`
                }</p>
                ${
                  immediateParent
                    ? `<button class="action-pill" style="margin-top:0.6rem;width:100%;" data-select-clade="${immediateParent.id}">
                        🔍&minus; Zoom Out to ${immediateParent.scientificName} (${immediateParent.rank}) to See Sibling &amp; Cousin Descendants
                       </button>`
                    : ''
                }
               </div>`
            : descendants
                .map(
                  ({ node: desc, depth }) => `
                    <div
                      class="clade-card"
                      data-select-clade="${desc.id}"
                      style="margin-left:${Math.min(depth - 1, 4) * 0.65}rem;border-left:3px solid ${desc.stratigraphy.icsColorHex};"
                    >
                      <div class="clade-card-row">
                        ${renderTaxonThumbHtml(desc, state, 'tile')}
                        <div class="clade-card-body">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.35rem;">
                            <span style="font-size:0.82rem;">
                              <span style="color:var(--accent-amber);">&rdsh;</span>
                              <strong><em>${desc.scientificName}</em></strong>
                            </span>
                            <span class="badge">${desc.rank}</span>
                          </div>
                          <div style="font-size:0.74rem;color:var(--text-muted);margin-top:0.15rem;">
                            ${desc.commonName} &bull; ${desc.stratigraphy.earlyAgeMa}–${desc.stratigraphy.lateAgeMa} Ma
                            ${desc.extinct ? '' : ' <strong style="color:var(--accent-emerald);">&bull; Living Descendant</strong>'}
                          </div>
                        </div>
                      </div>
                    </div>
                  `,
                )
                .join('')
        }
      </section>
    </div>
  `;
}
