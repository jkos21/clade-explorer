import type { CSSProperties, ReactElement } from 'react';
import type { DomainId } from '../../domain/contracts.ts';
import { getDomainMeta } from '../../domain/taxonomyDatabase.ts';

export interface DomainBadgeProps {
  domain: DomainId;
  showLabel?: boolean;
  className?: string;
}

function renderDomainIcon(domain: DomainId): ReactElement {
  switch (domain) {
    case 'ANIMAL':
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="7" cy="8" r="2.2" />
          <circle cx="12" cy="6.2" r="2.2" />
          <circle cx="17" cy="8" r="2.2" />
          <path d="M12 11c-3.3 0-6 2.5-6 5.2 0 1.8 1.5 3.1 3.4 3.1 1 0 1.8-.4 2.6-.4s1.6.4 2.6.4c1.9 0 3.4-1.3 3.4-3.1 0-2.7-2.7-5.2-6-5.2z" />
        </svg>
      );
    case 'PLANT':
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17 4C11.5 4 7 8.2 7 13.7c0 1.6.4 3.1 1.2 4.3L5 21.2l1.4 1.4 3.2-3.2c1.2.8 2.7 1.2 4.3 1.2C19.4 20.6 21 15.8 21 4h-4zm-4.2 12.6L9.4 13.2l1.4-1.4 2.4 2.4 3.6-5.4 1.6 1.1-5.6 6.7z" />
        </svg>
      );
    case 'FUNGI':
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 3C7 3 3.5 6.4 3.5 10.5c0 .8.7 1.5 1.5 1.5h4.2v7.2c0 1 0.8 1.8 1.8 1.8h2c1 0 1.8-.8 1.8-1.8V12H19c.8 0 1.5-.7 1.5-1.5C20.5 6.4 17 3 12 3z" />
        </svg>
      );
    case 'BACTERIA':
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="6" y="7" width="12" height="10" rx="5" />
          <circle cx="10" cy="12" r="1.3" fill="currentColor" />
          <circle cx="14.2" cy="12" r="1" fill="currentColor" />
          <path d="M6 12H2m16 0h4" />
        </svg>
      );
    case 'ARCHAEA':
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="5" />
          <path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
        </svg>
      );
    case 'PROTIST':
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 4c4.5 0 7 3.2 7 7.5 0 4-3.1 8.5-7.2 8.5-3.9 0-6.8-3.4-6.8-7.4C5 7.4 8 4 12 4z" />
          <circle cx="11.5" cy="11.5" r="2.2" fill="currentColor" />
        </svg>
      );
    case 'ROOT':
    default:
      return (
        <svg className="domain-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="3" fill="currentColor" />
          <circle cx="5" cy="6" r="2" />
          <circle cx="19" cy="6" r="2" />
          <circle cx="5" cy="18" r="2" />
          <circle cx="19" cy="18" r="2" />
          <path d="M6.6 7.4L10 10.4M17.4 7.4L14 10.4M6.6 16.6L10 13.6M17.4 16.6L14 13.6" />
        </svg>
      );
  }
}

export function DomainBadge(props: DomainBadgeProps): ReactElement {
  const { domain, showLabel = true, className } = props;
  const meta = getDomainMeta(domain);

  const badgeStyle: CSSProperties = {
    ['--domain-badge-fg' as string]: meta.themeColor,
    ['--domain-badge-bg' as string]: `${meta.themeColor}24`,
    ['--domain-badge-border' as string]: `${meta.themeColor}59`,
  };

  const classes = [
    'domain-badge',
    showLabel ? '' : 'domain-badge--icon-only',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      style={badgeStyle}
      data-domain={domain}
      aria-label={showLabel ? undefined : meta.displayName}
      title={meta.displayName}
    >
      {renderDomainIcon(domain)}
      {showLabel ? <span>{meta.displayName}</span> : null}
    </span>
  );
}
