// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaArrowLeft, FaLink, FaEnvelope, FaPhone } from 'react-icons/fa';
import type { DedupeMatchType } from '../../../../../contracts/dedup/duplicate-detection.contract';
import { useTranslation } from '../../../hooks';

interface ComparisonHeaderProps {
  confidenceScore: number;
  matchType?: DedupeMatchType;
  onBack?: () => void;
}

/**
 * Gets the match type badge based on detection method
 */
const getMatchTypeBadge = (
  matchType: DedupeMatchType | undefined,
  t: (key: string) => string
) => {
  if (!matchType) return null;

  const badgeClasses =
    'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium';

  switch (matchType) {
    case 'exact':
      return (
        <span
          className={`${badgeClasses} bg-success-100 text-success-800 dark:bg-success-950/30 dark:text-success-300`}
          data-testid="comparison-match-type-exact"
          title={t('matchType.exact')}
        >
          <FaLink className="mr-1.5 h-3 w-3" aria-hidden="true" />
          {t('matchType.exact')}
        </span>
      );
    case 'email_only':
      return (
        <span
          className={`${badgeClasses} bg-info-100 text-info-700 dark:bg-info-700/40 dark:text-info-200`}
          data-testid="comparison-match-type-email"
          title={t('matchType.email_only')}
        >
          <FaEnvelope className="mr-1.5 h-3 w-3" aria-hidden="true" />
          {t('matchType.email_only')}
        </span>
      );
    case 'phone_only':
      return (
        <span
          className={`${badgeClasses} bg-info-100 text-info-700 dark:bg-info-700/40 dark:text-info-200`}
          data-testid="comparison-match-type-phone"
          title={t('matchType.phone_only')}
        >
          <FaPhone className="mr-1.5 h-3 w-3" aria-hidden="true" />
          {t('matchType.phone_only')}
        </span>
      );
    case 'fuzzy':
      return (
        <span
          className={`${badgeClasses} bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200`}
          data-testid="comparison-match-type-fuzzy"
          title={t('matchType.fuzzy')}
        >
          {t('matchType.fuzzy')}
        </span>
      );
    default:
      return null;
  }
};

/**
 * Header component for the duplicate comparison view
 * Displays page title, description, confidence score, and match type
 */
export const ComparisonHeader: React.FC<ComparisonHeaderProps> = ({
  confidenceScore,
  matchType,
  onBack,
}) => {
  const { tDuplicates, tAccessibility } = useTranslation();
  const confidencePercentage = Math.round(confidenceScore * 100);

  return (
    <header
      className="flex items-center justify-between"
      data-testid="duplicates-comparison-header"
    >
      <div className="flex items-center gap-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-md p-2 hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
            aria-label={tAccessibility('goBackToDuplicateList')}
            data-testid="duplicates-comparison-back-button"
          >
            <FaArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <div>
          <h1
            className="text-3xl font-bold tracking-tight"
            data-testid="duplicates-comparison-title"
          >
            {tDuplicates('comparison.title')}
          </h1>
          <p
            className="mt-2 text-sm text-muted-foreground"
            data-testid="duplicates-comparison-description"
          >
            {tDuplicates('comparison.description')}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        {getMatchTypeBadge(matchType, tDuplicates)}
        <div
          className="text-sm text-muted-foreground"
          aria-label={`Confidence score: ${confidencePercentage} percent`}
          data-testid="duplicates-comparison-confidence"
        >
          {tDuplicates('comparison.confidence')}:{' '}
          <span className="font-medium" aria-hidden="true">
            {confidencePercentage}%
          </span>
        </div>
      </div>
    </header>
  );
};
