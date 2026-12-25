import type { ReactElement } from 'react';
import { resolveLegacyTaxonId } from '../../data/seedTaxa/index.ts';
import type {
  TaxonNode,
  WhosCloserChallenge,
} from '../../domain/contracts.ts';
import {
  getDomainMeta,
  getRankLabel,
  getTaxonDisplayName,
  getTaxonShortName,
  taxonomyDatabase,
} from '../../domain/taxonomyDatabase.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpeciesImage } from '../common/SpeciesImage.tsx';

export interface WhosCloserGameScreenProps {
  challenges: readonly WhosCloserChallenge[];
  currentChallengeIndex: number;
  selectedCandidateId: string | null;
  score: number;
  streak: number;
  totalAnswered: number;
  resolveTaxon?: (id: string) => TaxonNode | null;
  onAnswerSelected: (candidateId: string) => void;
  onNextChallenge: () => void;
  onInspectMrcaInComparator: (taxonA: TaxonNode, taxonB: TaxonNode) => void;
  onJumpToTaxon: (taxon: TaxonNode) => void;
  onOpenFreeComparator: () => void;
}

function defaultResolveTaxon(id: string): TaxonNode | null {
  return taxonomyDatabase.getTaxonById(resolveLegacyTaxonId(id));
}

interface CandidateChoiceCardProps {
  taxon: TaxonNode;
  label: string;
  isAnswered: boolean;
  isSelected: boolean;
  isCloserWinner: boolean;
  testId: string;
  onSelect: () => void;
}

function CandidateChoiceCard({
  taxon,
  label,
  isAnswered,
  isSelected,
  isCloserWinner,
  testId,
  onSelect,
}: CandidateChoiceCardProps): ReactElement {
  const domainMeta = getDomainMeta(taxon.domain);
  const borderColor = !isAnswered
    ? 'var(--bio-outline, #c4d5cc)'
    : isCloserWinner
      ? 'var(--bio-extant, #10B981)'
      : isSelected
        ? 'var(--bio-extinct-amber, #FB923C)'
        : 'var(--bio-outline, #c4d5cc)';

  const backgroundColor = !isAnswered
    ? 'var(--bio-surface, #ffffff)'
    : isCloserWinner
      ? 'rgba(16, 185, 129, 0.12)'
      : isSelected
        ? 'rgba(251, 146, 60, 0.14)'
        : 'var(--bio-surface, #ffffff)';

  const clueSnippet = isAnswered
    ? taxon.synapomorphy.trim() || taxon.description.trim()
    : taxon.habitat.trim() || taxon.dietOrMetabolism.trim();

  return (
    <button
      type="button"
      disabled={isAnswered}
      aria-pressed={isSelected}
      onClick={onSelect}
      data-testid={testId}
      className="taxon-rich-card"
      style={{
        borderColor,
        backgroundColor,
        cursor: isAnswered ? 'default' : 'pointer',
        minHeight: '48px',
      }}
    >
      <div
        className="taxon-card-media taxon-card-media--tall"
        style={{ backgroundColor: `${domainMeta.themeColor}1a` }}
      >
        <SpeciesImage taxon={taxon} variant="card" />
        <div className="taxon-card-scrim" aria-hidden="true" />
        <span
          style={{
            position: 'absolute',
            top: '8px',
            left: '8px',
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
            color: '#ffffff',
            borderRadius: '6px',
            padding: '3px 7px',
            fontSize: '0.66rem',
            fontWeight: 800,
          }}
        >
          {label}
        </span>
        <div style={{ position: 'absolute', top: '8px', right: '8px' }}>
          <DomainBadge domain={taxon.domain} showLabel={false} />
        </div>
        {isAnswered && isCloserWinner && (
          <span
            style={{
              position: 'absolute',
              bottom: 0,
              right: 0,
              backgroundColor: 'var(--bio-primary, #047857)',
              color: 'var(--bio-on-primary, #ffffff)',
              borderTopLeftRadius: '10px',
              padding: '4px 8px',
              fontSize: '0.66rem',
              fontWeight: 800,
            }}
          >
            ✓ CLOSER RELATIVE
          </span>
        )}
      </div>

      <div className="taxon-rich-card-body">
        <div
          style={{
            fontSize: '0.95rem',
            fontWeight: 800,
            lineHeight: 1.25,
            color: 'var(--bio-on-surface, #131d18)',
          }}
        >
          {getTaxonShortName(taxon)}
        </div>
        <div
          style={{
            fontSize: '0.75rem',
            fontStyle: 'italic',
            color: 'var(--bio-on-surface-variant, #405349)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {taxon.scientificName}
        </div>
        {clueSnippet && (
          <div className="taxon-card-trait">{clueSnippet}</div>
        )}
        <div
          className="taxon-card-era"
          style={{ color: domainMeta.themeColor }}
        >
          <ExtinctionBadge
            isExtinct={taxon.isExtinct}
            extinctionTime={taxon.extinctionTime}
            compact={true}
          />
          <span>
            {getRankLabel(taxon.rank)} • {taxon.temporalRange}
          </span>
        </div>
      </div>
    </button>
  );
}

export function WhosCloserGameScreen({
  challenges,
  currentChallengeIndex,
  selectedCandidateId,
  score,
  streak,
  totalAnswered,
  resolveTaxon = defaultResolveTaxon,
  onAnswerSelected,
  onNextChallenge,
  onInspectMrcaInComparator,
  onJumpToTaxon,
  onOpenFreeComparator,
}: WhosCloserGameScreenProps): ReactElement {
  if (challenges.length === 0) {
    return (
      <section
        className="whos-closer-screen"
        data-testid="whos_closer_game_screen"
        style={{
          padding: '32px 16px',
          textAlign: 'center',
          color: 'var(--bio-on-surface-variant, #405349)',
        }}
      >
        <p>No phylogenetic puzzles available.</p>
      </section>
    );
  }

  const safeIndex =
    ((currentChallengeIndex % challenges.length) + challenges.length) %
    challenges.length;
  const challenge = challenges[safeIndex]!;

  const anchorTaxon = resolveTaxon(challenge.anchorTaxonId);
  const candidateA = resolveTaxon(challenge.candidateAId);
  const candidateB = resolveTaxon(challenge.candidateBId);
  const mrcaCloser = resolveTaxon(challenge.mrcaWithCloserId);
  const mrcaFarther = resolveTaxon(challenge.mrcaWithFartherId);
  const closerCandidate =
    challenge.closerCandidateId === challenge.candidateAId
      ? candidateA
      : candidateB;

  const isAnswered = selectedCandidateId !== null;
  const isCorrect = selectedCandidateId === challenge.closerCandidateId;

  return (
    <section
      className="whos-closer-screen"
      data-testid="whos_closer_game_screen"
      aria-label="Who's Closer Phylogenetic Game"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '16px',
        maxWidth: '920px',
        margin: '0 auto',
      }}
    >
      {/* Top Scoreboard Header */}
      <header
        style={{
          backgroundColor: 'var(--bio-surface, #ffffff)',
          border: '1px solid var(--bio-outline, #c4d5cc)',
          borderRadius: '16px',
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.16)',
              color: 'var(--bio-on-surface, #131d18)',
              borderRadius: '10px',
              padding: '6px 10px',
              fontSize: '0.8rem',
              fontWeight: 800,
            }}
          >
            🔥 Streak: {streak}
          </span>
          <span
            data-testid="whos_closer_score"
            style={{
              backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              color: 'var(--bio-primary, #10B981)',
              borderRadius: '10px',
              padding: '6px 10px',
              fontSize: '0.8rem',
              fontWeight: 800,
            }}
          >
            Score: {score} / {totalAnswered}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenFreeComparator}
          data-testid="free_mrca_comparator_button"
          style={{
            minHeight: '48px',
            padding: '0 14px',
            borderRadius: '12px',
            border: '1px solid var(--bio-outline, #c4d5cc)',
            backgroundColor: 'var(--bio-surface, #ffffff)',
            color: 'var(--bio-on-surface, #131d18)',
            fontWeight: 700,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          Free MRCA Comparator ⇄
        </button>
      </header>

      {/* Puzzle Progress */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            fontSize: '0.74rem',
            fontWeight: 800,
            color: 'var(--bio-primary, #10B981)',
          }}
        >
          PHYLOGENETIC PUZZLE {safeIndex + 1} OF {challenges.length}
        </span>
        <span
          style={{
            fontSize: '0.74rem',
            color: 'var(--bio-on-surface-variant, #405349)',
          }}
        >
          Tap the organism more closely related to the anchor
        </span>
      </div>

      {/* Anchor Organism Card */}
      {anchorTaxon && (
        <article
          data-testid="whos_closer_anchor_card"
          style={{
            backgroundColor: 'var(--bio-surface, #ffffff)',
            border: `1.5px solid ${getDomainMeta(anchorTaxon.domain).themeColor}`,
            borderRadius: '20px',
            overflow: 'hidden',
          }}
        >
          <div className="taxon-card-media taxon-card-media--hero">
            <SpeciesImage taxon={anchorTaxon} variant="card" />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(to bottom, rgba(0,0,0,0.08), rgba(0,0,0,0.78))',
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
                }}
              >
                <span
                  style={{
                    backgroundColor: 'rgba(0, 0, 0, 0.68)',
                    color: '#ffffff',
                    borderRadius: '8px',
                    padding: '4px 8px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                  }}
                >
                  FOCAL ORGANISM
                </span>
                <DomainBadge domain={anchorTaxon.domain} />
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={() => onJumpToTaxon(anchorTaxon)}
                  style={{
                    alignSelf: 'flex-start',
                    display: 'inline-flex',
                    alignItems: 'center',
                    minWidth: '48px',
                    minHeight: '48px',
                    background: 'none',
                    border: 'none',
                    padding: '4px 0',
                    margin: 0,
                    color: '#ffffff',
                    fontSize: '1.2rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {getTaxonShortName(anchorTaxon)} ↗
                </button>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                    color: 'rgba(255, 255, 255, 0.88)',
                    fontSize: '0.78rem',
                    fontStyle: 'italic',
                  }}
                >
                  <span>
                    {anchorTaxon.scientificName} • {getRankLabel(anchorTaxon.rank)}
                  </span>
                  <ExtinctionBadge
                    isExtinct={anchorTaxon.isExtinct}
                    extinctionTime={anchorTaxon.extinctionTime}
                    compact={true}
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={{ padding: '14px', textAlign: 'center' }}>
            <h1
              style={{
                margin: 0,
                fontSize: '1.05rem',
                fontWeight: 800,
                color: 'var(--bio-on-surface, #131d18)',
              }}
            >
              {challenge.promptTitle}
            </h1>
          </div>
        </article>
      )}

      {/* Head-to-Head Candidate Cards */}
      <div className="taxon-tile-grid">
        {candidateA && (
          <CandidateChoiceCard
            taxon={candidateA}
            label="CANDIDATE A"
            isAnswered={isAnswered}
            isSelected={selectedCandidateId === candidateA.id}
            isCloserWinner={challenge.closerCandidateId === candidateA.id}
            testId="whos_closer_candidate_a"
            onSelect={() => {
              if (!isAnswered) {
                onAnswerSelected(candidateA.id);
              }
            }}
          />
        )}
        {candidateB && (
          <CandidateChoiceCard
            taxon={candidateB}
            label="CANDIDATE B"
            isAnswered={isAnswered}
            isSelected={selectedCandidateId === candidateB.id}
            isCloserWinner={challenge.closerCandidateId === candidateB.id}
            testId="whos_closer_candidate_b"
            onSelect={() => {
              if (!isAnswered) {
                onAnswerSelected(candidateB.id);
              }
            }}
          />
        )}
      </div>

      {/* Reveal Card */}
      {isAnswered && (
        <section
          aria-live="polite"
          data-testid="whos_closer_reveal_card"
          style={{
            borderRadius: '20px',
            border: `2px solid ${
              isCorrect
                ? 'var(--bio-extant, #10B981)'
                : 'var(--bio-extinct-amber, #FB923C)'
            }`,
            backgroundColor: isCorrect
              ? 'rgba(16, 185, 129, 0.10)'
              : 'rgba(251, 146, 60, 0.12)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: '1.12rem',
              fontWeight: 800,
              color: isCorrect
                ? 'var(--bio-extant, #047857)'
                : 'var(--bio-extinct-amber, #C2410C)',
            }}
          >
            {isCorrect ? '✓ Correct! 🎉' : '🧬 Surprising Evolution!'}
          </h2>

          {mrcaCloser && (
            <div
              style={{
                backgroundColor: 'var(--bio-surface, #ffffff)',
                border: '1px solid var(--bio-outline, #c4d5cc)',
                borderRadius: '14px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: 'var(--bio-primary, #10B981)',
                }}
              >
                SHARED ANCESTOR (MRCA): {getTaxonDisplayName(mrcaCloser).toUpperCase()}
              </div>
              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: 'var(--bio-on-surface, #131d18)',
                }}
              >
                Divergence Era: {mrcaCloser.temporalRange} ({mrcaCloser.geologicalPeriod})
              </div>
              <div
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--bio-on-surface-variant, #405349)',
                }}
              >
                Shared Defining Trait: {mrcaCloser.synapomorphy}
              </div>

              {mrcaFarther && (
                <div
                  style={{
                    marginTop: '6px',
                    paddingTop: '6px',
                    borderTop: '1px solid var(--bio-outline, #c4d5cc)',
                    fontSize: '0.75rem',
                    fontStyle: 'italic',
                    color: 'var(--bio-on-surface-variant, #405349)',
                  }}
                >
                  By contrast, the farther candidate split earlier at{' '}
                  {getTaxonDisplayName(mrcaFarther)} ({mrcaFarther.temporalRange}).
                </div>
              )}
            </div>
          )}

          <p
            style={{
              margin: 0,
              fontSize: '0.84rem',
              lineHeight: 1.5,
              color: 'var(--bio-on-surface, #131d18)',
            }}
          >
            {challenge.funFactExplanation}
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            {anchorTaxon && closerCandidate && (
              <button
                type="button"
                onClick={() =>
                  onInspectMrcaInComparator(anchorTaxon, closerCandidate)
                }
                data-testid="whos_closer_inspect_mrca_button"
                style={{
                  flex: '1 1 200px',
                  minHeight: '48px',
                  borderRadius: '12px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  color: 'var(--bio-on-surface, #131d18)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  padding: '0 12px',
                }}
              >
                View Full Split in Comparator ⇄
              </button>
            )}
            <button
              type="button"
              onClick={onNextChallenge}
              data-testid="whos_closer_next_button"
              style={{
                flex: '1 1 180px',
                minHeight: '48px',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: 'var(--bio-primary, #047857)',
                color: 'var(--bio-on-primary, #ffffff)',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                padding: '0 14px',
              }}
            >
              Next Challenge →
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
