import type { ReactElement } from 'react';

export interface ExtinctionBadgeProps {
  isExtinct: boolean;
  extinctionTime?: string | null;
  compact?: boolean;
  className?: string;
}

export function ExtinctionBadge(props: ExtinctionBadgeProps): ReactElement {
  const { isExtinct, extinctionTime, compact = false, className } = props;
  const trimmedTime = extinctionTime?.trim() ?? '';

  const label = isExtinct
    ? !compact && trimmedTime.length > 0
      ? trimmedTime.includes('(')
        ? `Extinct • ${trimmedTime}`
        : `Extinct (${trimmedTime})`
      : 'Extinct'
    : 'Alive (Extant)';

  const classes = [
    'extinction-badge',
    isExtinct ? 'extinction-badge--extinct' : 'extinction-badge--extant',
    compact ? 'extinction-badge--compact' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      data-testid="extinction-badge"
      data-extinct={isExtinct ? 'true' : 'false'}
    >
      {isExtinct ? (
        <svg
          className="extinction-badge-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 2h12M6 22h12M7 2c0 5 5 7 5 10s-5 5-5 10M17 2c0 5-5 7-5 10s5 5 5 10" />
        </svg>
      ) : (
        <svg
          className="extinction-badge-icon"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M17.5 4C12 4 7.5 8 7.5 13.5c0 1.7.5 3.3 1.4 4.6L5.5 21.5 7 23l3.4-3.4c1.3.9 2.9 1.4 4.6 1.4 5.5 0 6.5-5.5 6.5-17h-4z" />
        </svg>
      )}
      <span>{label}</span>
    </span>
  );
}
