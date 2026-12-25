import type { ReactElement } from 'react';
import type { AppMode } from '../../domain/contracts.ts';

export interface BottomModeDockProps {
  activeMode: AppMode;
  discoveredCount: number;
  streakCount: number;
  journeyCount?: number;
  onModeSelected: (mode: AppMode) => void;
  onOpenAboutSheet?: () => void;
}

const MODE_ORDER: readonly AppMode[] = ['explore', 'journeys', 'game', 'field-guide'];

const MODE_LABELS: Readonly<Record<AppMode, string>> = {
  explore: 'Explore',
  journeys: 'Journeys',
  game: "Who's Closer?",
  'field-guide': 'Field Guide',
};

const MOBILE_SHORT_LABELS: Readonly<Record<AppMode, string>> = {
  explore: 'Explore',
  journeys: 'Journeys',
  game: 'Closer?',
  'field-guide': 'Guide',
};

function renderModeIcon(mode: AppMode): ReactElement {
  switch (mode) {
    case 'explore':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="5" r="2.2" />
          <circle cx="6" cy="18" r="2.2" />
          <circle cx="18" cy="18" r="2.2" />
          <path d="M12 7.2V12m0 0-5 3.8M12 12l5 3.8" />
        </svg>
      );
    case 'journeys':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" fill="currentColor" />
        </svg>
      );
    case 'game':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9.5 4a4.5 4.5 0 0 0-3.5 7.3A4 4 0 0 0 8 18.5h1.5V20h5v-1.5H16a4 4 0 0 0 2-7.2A4.5 4.5 0 0 0 14.5 4a3.5 3.5 0 0 0-5 0z" />
          <path d="M12 4v14.5" />
        </svg>
      );
    case 'field-guide':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5z" />
          <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 22V5.5z" />
        </svg>
      );
  }
}

function getModeBadgeText(
  mode: AppMode,
  journeyCount: number,
  streakCount: number,
  discoveredCount: number,
): string | null {
  switch (mode) {
    case 'explore':
      return null;
    case 'journeys':
      return String(journeyCount);
    case 'game':
      return streakCount > 0 ? `🔥${streakCount}` : null;
    case 'field-guide':
      return String(discoveredCount);
  }
}

export function BottomModeDock(props: BottomModeDockProps): ReactElement {
  const {
    activeMode,
    discoveredCount,
    streakCount,
    journeyCount = 6,
    onModeSelected,
    onOpenAboutSheet,
  } = props;

  return (
    <nav
      className="bottom-mode-dock"
      aria-label="Primary modes"
      data-testid="floating_mode_dock"
    >
      <ul className="bottom-mode-dock-list">
        {MODE_ORDER.map((mode) => {
          const isActive = activeMode === mode;
          const label = MODE_LABELS[mode];
          const shortLabel = MOBILE_SHORT_LABELS[mode];
          const badgeText = getModeBadgeText(mode, journeyCount, streakCount, discoveredCount);

          return (
            <li key={mode} className="bottom-mode-dock-item">
              <button
                type="button"
                className={`dock-mode-btn${isActive ? ' is-active' : ''}`}
                data-mode={mode}
                data-testid={`dock_mode_${mode}`}
                aria-label={label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onModeSelected(mode)}
              >
                <span className="dock-mode-icon-wrap">
                  {renderModeIcon(mode)}
                  {badgeText !== null ? (
                    <span className="dock-mode-badge">{badgeText}</span>
                  ) : null}
                </span>
                <span className="dock-mode-label dock-mode-label--full">{label}</span>
                <span className="dock-mode-label dock-mode-label--compact" aria-hidden="true">
                  {shortLabel}
                </span>
              </button>
            </li>
          );
        })}

        <li className="bottom-mode-dock-item bottom-mode-dock-item--about">
          <button
            type="button"
            className="dock-mode-btn dock-mode-btn--about"
            data-testid="dock_about_button"
            aria-label="About and Provenance"
            onClick={() => onOpenAboutSheet?.()}
          >
            <span className="dock-mode-icon-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 16v-4m0-4h.01" />
              </svg>
            </span>
            <span className="dock-mode-label">About</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
