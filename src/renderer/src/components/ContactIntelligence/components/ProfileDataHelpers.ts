// SPDX-License-Identifier: EUPL-1.2

/**
 * Returns Tailwind utility classes encoding a confidence-score color band
 * (success/warning/error) for the public profile confidence badge.
 */
export const getProfileConfidenceColor = (confidence: number): string => {
  if (confidence >= 80)
    return 'bg-[var(--color-success-50)] text-[var(--color-success-700)]';
  if (confidence >= 60)
    return 'bg-[var(--color-warning-50)] text-[var(--color-warning-700)]';
  return 'bg-[var(--color-error-50)] text-[var(--color-error-700)]';
};

/**
 * Joins a list of profile data source identifiers into a human-readable,
 * Title-Cased comma-separated string (e.g. ["linkedin", "wikipedia"] -> "Linkedin, Wikipedia").
 */
export const formatProfileSources = (sources: string[]): string =>
  sources
    .map((source) => source.charAt(0).toUpperCase() + source.slice(1))
    .join(', ');
