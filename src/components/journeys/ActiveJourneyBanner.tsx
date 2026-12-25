import type { ReactElement } from 'react';
import type { EvolutionaryJourney } from '../../domain/contracts.ts';
import { getDomainMeta } from '../../domain/taxonomyDatabase.ts';

export interface ActiveJourneyBannerProps {
  journey: EvolutionaryJourney;
  stepIndex: number;
  onPreviousStep: () => void;
  onNextStep: () => void;
  onExitJourney: () => void;
}

export function ActiveJourneyBanner({
  journey,
  stepIndex,
  onPreviousStep,
  onNextStep,
  onExitJourney,
}: ActiveJourneyBannerProps): ReactElement | null {
  if (journey.stops.length === 0) {
    return null;
  }

  const safeIndex = Math.max(0, Math.min(stepIndex, journey.stops.length - 1));
  const stop = journey.stops[safeIndex];
  if (!stop) {
    return null;
  }

  const domainMeta = getDomainMeta(journey.domain);
  const progressPct = Math.round(((safeIndex + 1) / journey.stops.length) * 100);
  const isLastStop = safeIndex >= journey.stops.length - 1;

  return (
    <section
      className="active-journey-banner"
      aria-label={`Active tour: ${journey.title}`}
      data-testid="active_journey_banner"
      style={{
        backgroundColor: 'var(--bio-surface, #ffffff)',
        border: `2px solid ${domainMeta.themeColor}`,
        borderRadius: '18px',
        padding: '14px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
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
          className="journey-banner-pill"
          style={{
            backgroundColor: `${domainMeta.themeColor}22`,
            color: domainMeta.themeColor,
            borderRadius: '8px',
            padding: '4px 10px',
            fontSize: '0.75rem',
            fontWeight: 800,
          }}
        >
          🧭 {journey.title}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              color: 'var(--bio-on-surface-variant, #405349)',
            }}
          >
            Stop {safeIndex + 1} of {journey.stops.length}
          </span>
          <button
            type="button"
            onClick={onExitJourney}
            aria-label="End Tour"
            data-testid="journey_exit_button"
            style={{
              minWidth: '48px',
              minHeight: '48px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              color: 'var(--bio-on-surface, #131d18)',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Tour progress"
        aria-valuenow={safeIndex + 1}
        aria-valuemin={1}
        aria-valuemax={journey.stops.length}
        style={{
          width: '100%',
          height: '6px',
          borderRadius: '999px',
          backgroundColor: `${domainMeta.themeColor}33`,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            backgroundColor: domainMeta.themeColor,
            transition: 'width 200ms ease',
          }}
        />
      </div>

      <div>
        <h3
          style={{
            margin: 0,
            fontSize: '1rem',
            fontWeight: 800,
            color: 'var(--bio-on-surface, #131d18)',
          }}
        >
          Stop {safeIndex + 1} of {journey.stops.length}: {stop.title}
        </h3>
        <p
          style={{
            margin: '6px 0 0',
            fontSize: '0.84rem',
            lineHeight: 1.5,
            color: 'var(--bio-on-surface-variant, #405349)',
          }}
        >
          {stop.narrative}
        </p>
      </div>

      {stop.highlightQuestion && stop.highlightQuestion.trim().length > 0 && (
        <div
          style={{
            backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
            borderRadius: '10px',
            padding: '8px 12px',
            fontSize: '0.78rem',
            fontStyle: 'italic',
            fontWeight: 600,
            color: 'var(--bio-on-surface, #131d18)',
          }}
        >
          💡 {stop.highlightQuestion}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          paddingTop: '6px',
          borderTop: '1px solid var(--bio-outline, #c4d5cc)',
        }}
      >
        <button
          type="button"
          onClick={onPreviousStep}
          disabled={safeIndex <= 0}
          data-testid="journey_prev_button"
          style={{
            minHeight: '48px',
            padding: '0 16px',
            borderRadius: '12px',
            border: '1px solid var(--bio-outline, #c4d5cc)',
            backgroundColor: 'var(--bio-surface, #ffffff)',
            color: 'var(--bio-on-surface, #131d18)',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: safeIndex <= 0 ? 'not-allowed' : 'pointer',
            opacity: safeIndex <= 0 ? 0.5 : 1,
          }}
        >
          ← Previous
        </button>

        {!isLastStop ? (
          <button
            type="button"
            onClick={onNextStep}
            data-testid="journey_next_button"
            style={{
              minHeight: '48px',
              padding: '0 18px',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: 'var(--bio-primary, #047857)',
              color: 'var(--bio-on-primary, #ffffff)',
              fontWeight: 800,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Next Stop →
          </button>
        ) : (
          <button
            type="button"
            onClick={onExitJourney}
            data-testid="journey_finish_button"
            style={{
              minHeight: '48px',
              padding: '0 18px',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: 'var(--bio-primary, #047857)',
              color: 'var(--bio-on-primary, #ffffff)',
              fontWeight: 800,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Finish Tour 🎉
          </button>
        )}
      </div>
    </section>
  );
}
