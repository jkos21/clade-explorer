import { useState, type ReactElement } from 'react';
import { CANONICAL_SPLITS } from '../../data/canonicalSplits.ts';
import { resolveLegacyTaxonId } from '../../data/seedTaxa/index.ts';
import type {
  EvolutionaryJourney,
  EvolutionaryLeap,
  TaxonNode,
} from '../../domain/contracts.ts';
import {
  getDomainMeta,
  getTaxonShortName,
  taxonomyDatabase,
} from '../../domain/taxonomyDatabase.ts';
import type { SisterCladeSplit } from '../../types/lineage.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';

export interface JourneysScreenProps {
  journeys: readonly EvolutionaryJourney[];
  leaps: readonly EvolutionaryLeap[];
  canonicalSplits?: readonly SisterCladeSplit[];
  activeJourney: EvolutionaryJourney | null;
  activeJourneyStepIndex: number;
  resolveTaxon?: (id: string) => TaxonNode | null;
  onStartJourney: (journey: EvolutionaryJourney) => void;
  onSelectLeapClade: (cladeId: string) => void;
  onCompareSplit?: (leftCladeId: string, rightCladeId: string) => void;
  onExploreClade?: (cladeId: string) => void;
}

type JourneysSectionTab = 'tours' | 'leaps' | 'forks';

function defaultResolveTaxon(id: string): TaxonNode | null {
  return taxonomyDatabase.getTaxonById(resolveLegacyTaxonId(id));
}

export function JourneysScreen({
  journeys,
  leaps,
  canonicalSplits = CANONICAL_SPLITS,
  activeJourney,
  activeJourneyStepIndex,
  resolveTaxon = defaultResolveTaxon,
  onStartJourney,
  onSelectLeapClade,
  onCompareSplit,
  onExploreClade,
}: JourneysScreenProps): ReactElement {
  const [selectedSection, setSelectedSection] = useState<JourneysSectionTab>('tours');

  const handleExplore = (cladeId: string): void => {
    const canonical = resolveLegacyTaxonId(cladeId);
    if (onExploreClade) {
      onExploreClade(canonical);
    } else {
      onSelectLeapClade(canonical);
    }
  };

  return (
    <section
      className="journeys-screen"
      data-testid="journeys_screen"
      aria-label="Deep-Time Evolutionary Expeditions"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        padding: '16px',
        maxWidth: '960px',
        margin: '0 auto',
      }}
    >
      <header
        style={{
          backgroundColor: 'var(--bio-surface, #ffffff)',
          border: '1px solid var(--bio-outline, #c4d5cc)',
          borderRadius: '18px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '1.25rem',
              fontWeight: 800,
              color: 'var(--bio-on-surface, #131d18)',
            }}
          >
            Deep-Time Evolutionary Expeditions
          </h1>
          <p
            style={{
              margin: '4px 0 0',
              fontSize: '0.85rem',
              color: 'var(--bio-on-surface-variant, #405349)',
            }}
          >
            Step through curated evolutionary stories, trace planetary breakthroughs, or inspect major sister-clade splits.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Expedition sections"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-label={`Guided Tours (${journeys.length})`}
            aria-selected={selectedSection === 'tours'}
            onClick={() => setSelectedSection('tours')}
            data-testid="journeys_tab_tours"
            style={{
              flex: '1 1 96px',
              minHeight: '44px',
              padding: '8px 10px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                selectedSection === 'tours'
                  ? 'var(--bio-primary, #047857)'
                  : 'var(--bio-surface-variant, #e8f1ec)',
              color:
                selectedSection === 'tours'
                  ? 'var(--bio-on-primary, #ffffff)'
                  : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.78rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            🧭 Tours ({journeys.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-label={`Major Leaps (${leaps.length})`}
            aria-selected={selectedSection === 'leaps'}
            onClick={() => setSelectedSection('leaps')}
            data-testid="journeys_tab_leaps"
            style={{
              flex: '1 1 96px',
              minHeight: '44px',
              padding: '8px 10px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                selectedSection === 'leaps'
                  ? 'var(--bio-primary, #047857)'
                  : 'var(--bio-surface-variant, #e8f1ec)',
              color:
                selectedSection === 'leaps'
                  ? 'var(--bio-on-primary, #ffffff)'
                  : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.78rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            ⚡ Leaps ({leaps.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-label={`Major Evolutionary Forks (${canonicalSplits.length})`}
            aria-selected={selectedSection === 'forks'}
            onClick={() => setSelectedSection('forks')}
            data-testid="journeys_tab_forks"
            style={{
              flex: '1 1 96px',
              minHeight: '44px',
              padding: '8px 10px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor:
                selectedSection === 'forks'
                  ? 'var(--bio-primary, #047857)'
                  : 'var(--bio-surface-variant, #e8f1ec)',
              color:
                selectedSection === 'forks'
                  ? 'var(--bio-on-primary, #ffffff)'
                  : 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              fontSize: '0.78rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            ⑂ Forks ({canonicalSplits.length})
          </button>
        </div>
      </header>

      {selectedSection === 'tours' && (
        <div
          role="tabpanel"
          aria-label="Guided Evolutionary Tours"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '16px',
          }}
        >
          {journeys.map((journey) => {
            const isActive = activeJourney?.id === journey.id;
            const domainMeta = getDomainMeta(journey.domain);
            const heroTaxon = resolveTaxon(journey.heroTaxonId);
            const previewStops = journey.stops
              .map((s, idx) => `${idx + 1}. ${s.title}`)
              .join('  →  ');

            return (
              <article
                key={journey.id}
                data-testid={`journey_card_${journey.id}`}
                style={{
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  border: `${isActive ? '2px' : '1px'} solid ${
                    isActive ? domainMeta.themeColor : 'var(--bio-outline, #c4d5cc)'
                  }`,
                  borderRadius: '20px',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  className="taxon-card-media taxon-card-media--hero"
                  style={{
                    backgroundColor: `${domainMeta.themeColor}22`,
                  }}
                >
                  {heroTaxon && (
                    <SpeciesImage
                      taxon={heroTaxon}
                      variant="card"
                      alt={journey.title}
                    />
                  )}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background:
                        'linear-gradient(to bottom, rgba(0,0,0,0.18), rgba(0,0,0,0.78))',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      padding: '12px',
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
                      <DomainBadge domain={journey.domain} />
                      <span
                        style={{
                          backgroundColor: 'rgba(0, 0, 0, 0.68)',
                          color: '#ffffff',
                          borderRadius: '10px',
                          padding: '4px 8px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                        }}
                      >
                        ⏱ {journey.eraSpan} • {journey.stops.length} Stops
                      </span>
                    </div>
                    <h2
                      style={{
                        margin: 0,
                        color: '#ffffff',
                        fontSize: '1.12rem',
                        fontWeight: 800,
                      }}
                    >
                      {journey.title}
                    </h2>
                  </div>
                </div>

                <div
                  style={{
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    flex: 1,
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.84rem',
                      lineHeight: 1.45,
                      color: 'var(--bio-on-surface-variant, #405349)',
                    }}
                  >
                    {journey.subtitle}
                  </p>

                  <div
                    style={{
                      backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                      borderRadius: '12px',
                      padding: '10px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        color: 'var(--bio-primary, #047857)',
                        letterSpacing: '0.04em',
                      }}
                    >
                      TOUR MILESTONES ({journey.stops.length} STOPS)
                    </div>
                    <div
                      style={{
                        marginTop: '4px',
                        fontSize: '0.76rem',
                        color: 'var(--bio-on-surface, #131d18)',
                        lineHeight: 1.4,
                      }}
                    >
                      {previewStops}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartJourney(journey)}
                    style={{
                      marginTop: 'auto',
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: 'none',
                      backgroundColor: 'var(--bio-primary, #047857)',
                      color: 'var(--bio-on-primary, #ffffff)',
                      fontWeight: 800,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      padding: '0 14px',
                    }}
                  >
                    {isActive
                      ? `▶ Resume Tour (Stop ${activeJourneyStepIndex + 1} of ${journey.stops.length})`
                      : `▶ Start Tour (${journey.stops.length} Interactive Stops)`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedSection === 'leaps' && (
        <div
          role="tabpanel"
          aria-label="Major Evolutionary Leaps"
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          {leaps.map((leap, idx) => {
            const domainMeta = getDomainMeta(leap.domain);
            const targetTaxon = resolveTaxon(leap.cladeId);
            const targetName = targetTaxon
              ? getTaxonShortName(targetTaxon)
              : leap.cladeId;

            return (
              <article
                key={leap.id}
                data-testid={`leap_card_${leap.id}`}
                style={{
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'stretch',
                }}
              >
                <div
                  style={{
                    width: '32px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--bio-primary, #047857)',
                      color: 'var(--bio-on-primary, #ffffff)',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {idx + 1}
                  </div>
                  {idx < leaps.length - 1 && (
                    <div
                      style={{
                        width: '2px',
                        flex: 1,
                        marginTop: '4px',
                        backgroundColor: `${domainMeta.themeColor}55`,
                      }}
                    />
                  )}
                </div>

                <div
                  style={{
                    flex: 1,
                    backgroundColor: 'var(--bio-surface, #ffffff)',
                    border: `1px solid ${domainMeta.themeColor}55`,
                    borderRadius: '16px',
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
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
                        backgroundColor: `${domainMeta.themeColor}22`,
                        color: domainMeta.themeColor,
                        borderRadius: '8px',
                        padding: '4px 8px',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                      }}
                    >
                      ⚡ {leap.timeAgo} • {leap.geologicalEra}
                    </span>
                    <DomainBadge domain={leap.domain} showLabel={false} />
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    {targetTaxon && (
                      <span
                        style={{
                          width: '50px',
                          height: '50px',
                          borderRadius: '12px',
                          overflow: 'hidden',
                          flexShrink: 0,
                          border: `1px solid ${domainMeta.themeColor}44`,
                        }}
                      >
                        <SpeciesImage taxon={targetTaxon} variant="thumb" />
                      </span>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h2
                        style={{
                          margin: 0,
                          fontSize: '1.02rem',
                          fontWeight: 800,
                          color: 'var(--bio-on-surface, #131d18)',
                        }}
                      >
                        {leap.title}
                      </h2>
                    </div>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.84rem',
                      lineHeight: 1.45,
                      color: 'var(--bio-on-surface-variant, #405349)',
                    }}
                  >
                    {leap.summary}
                  </p>

                  <div
                    style={{
                      backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                      borderRadius: '10px',
                      padding: '10px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        color: 'var(--bio-primary, #10B981)',
                        letterSpacing: '0.04em',
                      }}
                    >
                      IMPACT ON PLANETARY LIFE
                    </div>
                    <div
                      style={{
                        marginTop: '3px',
                        fontSize: '0.8rem',
                        lineHeight: 1.4,
                        color: 'var(--bio-on-surface, #131d18)',
                      }}
                    >
                      {leap.impactOnLife}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectLeapClade(resolveLegacyTaxonId(leap.cladeId))}
                    style={{
                      minHeight: '48px',
                      borderRadius: '10px',
                      border: '1px solid var(--bio-outline, #c4d5cc)',
                      backgroundColor: 'var(--bio-surface, #ffffff)',
                      color: 'var(--bio-on-surface, #131d18)',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      padding: '0 14px',
                    }}
                  >
                    🧭 Jump to {targetName}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedSection === 'forks' && (
        <div
          role="tabpanel"
          aria-label="Major Evolutionary Forks"
          style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
        >
          {canonicalSplits.map((split) => {
            const leftId = resolveLegacyTaxonId(split.leftBranch.cladeId);
            const rightId = resolveLegacyTaxonId(split.rightBranch.cladeId);
            const parentId = resolveLegacyTaxonId(split.parentCladeId);

            return (
              <article
                key={split.id}
                data-testid={`canonical_split_${split.id}`}
                style={{
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  borderRadius: '18px',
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
                    alignItems: 'flex-start',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                        color: 'var(--bio-primary, #10B981)',
                        borderRadius: '8px',
                        padding: '4px 8px',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                      }}
                    >
                      ⑂ DIVERGENCE ~{split.divergenceAgeMa} Ma
                    </span>
                    <h2
                      style={{
                        margin: '6px 0 4px',
                        fontSize: '1.05rem',
                        fontWeight: 800,
                        color: 'var(--bio-on-surface, #131d18)',
                      }}
                    >
                      {split.title}
                    </h2>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.82rem',
                        lineHeight: 1.45,
                        color: 'var(--bio-on-surface-variant, #405349)',
                      }}
                    >
                      {split.geologicalContext}
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                    gap: '12px',
                  }}
                >
                  {[split.leftBranch, split.rightBranch].map((branch) => {
                    const branchCanonicalId = resolveLegacyTaxonId(branch.cladeId);
                    const branchTaxon = resolveTaxon(branchCanonicalId);
                    return (
                      <div
                        key={branch.cladeId}
                        style={{
                          backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                          borderRadius: '14px',
                          padding: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                          }}
                        >
                          {branchTaxon && (
                            <span
                              style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '10px',
                                overflow: 'hidden',
                                flexShrink: 0,
                                border: '1px solid var(--bio-outline, #c4d5cc)',
                              }}
                            >
                              <SpeciesImage taxon={branchTaxon} variant="thumb" />
                            </span>
                          )}
                          <h3
                            style={{
                              margin: 0,
                              fontSize: '0.92rem',
                              fontWeight: 800,
                              color: 'var(--bio-on-surface, #131d18)',
                            }}
                          >
                            {branch.label}
                          </h3>
                        </div>
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: '18px',
                            fontSize: '0.78rem',
                            lineHeight: 1.4,
                            color: 'var(--bio-on-surface-variant, #405349)',
                          }}
                        >
                          {branch.keySynapomorphies.map((trait) => (
                            <li key={trait}>{trait}</li>
                          ))}
                        </ul>
                        <div
                          style={{
                            fontSize: '0.76rem',
                            color: 'var(--bio-on-surface, #131d18)',
                          }}
                        >
                          <strong>Living descendants:</strong> {branch.livingDescendants}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleExplore(branchCanonicalId)}
                          style={{
                            marginTop: 'auto',
                            minHeight: '48px',
                            borderRadius: '10px',
                            border: '1px solid var(--bio-outline, #c4d5cc)',
                            backgroundColor: 'var(--bio-surface, #ffffff)',
                            color: 'var(--bio-on-surface, #131d18)',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            padding: '0 12px',
                          }}
                        >
                          Explore {branch.label.split(' ')[0]} →
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  {onCompareSplit && (
                    <button
                      type="button"
                      onClick={() => onCompareSplit(leftId, rightId)}
                      style={{
                        flex: '1 1 220px',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: 'none',
                        backgroundColor: 'var(--bio-primary, #047857)',
                        color: 'var(--bio-on-primary, #ffffff)',
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        cursor: 'pointer',
                        padding: '0 16px',
                      }}
                    >
                      Compare Split in MRCA Comparator ⇄
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExplore(parentId)}
                    style={{
                      flex: '1 1 180px',
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: '1px solid var(--bio-outline, #c4d5cc)',
                      backgroundColor: 'var(--bio-surface, #ffffff)',
                      color: 'var(--bio-on-surface, #131d18)',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      padding: '0 14px',
                    }}
                  >
                    Inspect Ancestor Clade
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
