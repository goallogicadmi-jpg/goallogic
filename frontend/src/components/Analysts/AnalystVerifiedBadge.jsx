import { ANALYST_TRANSPARENCY_COPY } from '../../utils/analystDisplayUtils';
import './AnalystVerifiedBadge.css';

export default function AnalystVerifiedBadge({ compact = false, showSubtitle = true }) {
  const hint = compact
    ? ANALYST_TRANSPARENCY_COPY.accountBadgeHintCompact
    : ANALYST_TRANSPARENCY_COPY.accountBadgeHint;
  const accessibleName = `${ANALYST_TRANSPARENCY_COPY.accountBadge}. ${hint}`;

  return (
    <div
      className={`analyst-verified-badge${compact ? ' analyst-verified-badge--compact' : ''}`}
      title={ANALYST_TRANSPARENCY_COPY.accountBadgeHint}
      aria-label={accessibleName}
    >
      <span className="analyst-verified-badge__line">
        <svg className="analyst-verified-badge__check" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M6.2 11.1 3.4 8.3l-.9.9 3.7 3.7 7.4-7.4-.9-.9-6.5 6.5z"
            fill="currentColor"
          />
        </svg>
        {ANALYST_TRANSPARENCY_COPY.accountBadge}
      </span>
      {showSubtitle ? (
        <span className="analyst-verified-badge__subtitle">
          {ANALYST_TRANSPARENCY_COPY.accountBadgeSubtitle}
        </span>
      ) : null}
      <span className="analyst-verified-badge__hint">{hint}</span>
    </div>
  );
}
