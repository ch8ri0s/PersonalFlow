// SPDX-License-Identifier: EUPL-1.2
/**
 * SuggestionCard Component
 *
 * Displays a single AI suggestion with confidence indicator and action buttons.
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '../../ui/shadcn/card';
import { Button } from '../../ui/shadcn/button';
import { Badge } from '../../ui/shadcn/badge';
import { ConfidenceBadge } from '../ai/ConfidenceBadge';
import { cn } from '../../lib/utils';
import type { Suggestion, SuggestionType } from '../../hooks/ai/useSuggestions';

/**
 * Icon components for each suggestion type
 */
const typeIcons: Record<SuggestionType, React.ReactNode> = {
  contact: (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  ),
  company: (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
      />
    </svg>
  ),
  email: (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
      />
    </svg>
  ),
  phone: (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
      />
    </svg>
  ),
  relationship: (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
      />
    </svg>
  ),
  // Story 55.6 — briefcase-ish icon for a possible job change.
  job_change: (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
      />
    </svg>
  ),
};

/**
 * i18n keys for suggestion type labels
 */
const typeLabelKeys: Record<SuggestionType, string> = {
  contact: 'suggestions.contact',
  company: 'suggestions.company',
  email: 'suggestions.email',
  phone: 'suggestions.phone',
  relationship: 'suggestions.relationship',
  job_change: 'suggestions.jobChange',
};

export interface SuggestionCardProps {
  suggestion: Suggestion;
  onApprove: (id: string) => void;
  onDismiss: (id: string) => void;
  onDefer: (id: string) => void;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  isProcessing?: boolean;
  className?: string;
}

const getContactDisplayName = (
  payload: Record<string, unknown>,
  t: (key: string) => string
): string => {
  const firstName = payload.first_name || payload.firstName || '';
  const lastName = payload.last_name || payload.lastName || '';
  const fromParsed = `${firstName} ${lastName}`.trim();
  if (fromParsed) return fromParsed;
  // Fallback to raw name or email
  return (
    (payload.name as string) ||
    (payload.email as string) ||
    t('suggestions.unknownContact')
  );
};

/** Get classification badge label for contact suggestions (Story 5.7) */
const getClassificationLabel = (
  payload: Record<string, unknown>
): string | null => {
  const classification = payload.classification as string | undefined;
  if (classification === 'business_contact')
    return 'suggestions.classificationBusiness';
  if (classification === 'personal_contact')
    return 'suggestions.classificationPersonal';
  return null;
};

const getCompanyDisplayName = (
  payload: Record<string, unknown>,
  t: (key: string) => string
): string =>
  (payload.company_name as string) ||
  (payload.companyName as string) ||
  (payload.name as string) ||
  t('suggestions.unknownCompany');

/**
 * Get display name from suggestion payload
 */
const getDisplayName = (
  suggestion: Suggestion,
  t: (key: string) => string
): string => {
  const { payload, suggestionType } = suggestion;

  const handlers: Record<string, () => string> = {
    contact: () => getContactDisplayName(payload, t),
    company: () => getCompanyDisplayName(payload, t),
    email: () => (payload.address as string) || t('suggestions.unknownEmail'),
    phone: () => (payload.number as string) || t('suggestions.unknownPhone'),
    relationship: () =>
      payload.kind === 'employment_conflict'
        ? (payload.extracted_company_name as string) ||
          t('suggestions.employmentConflict')
        : t('suggestions.newRelationship'),
    job_change: () => t('suggestions.jobChangeTitle'),
  };

  return handlers[suggestionType]?.() ?? t('suggestions.unknown');
};

/**
 * Story 55.6 — evidence for a job-change hint: "newco.com → OldCo" (new sender
 * domain vs the recorded current employer). Domain-only, never the full sender
 * address (PII).
 */
const getJobChangeSecondaryInfo = (
  payload: Record<string, unknown>
): string | null => {
  const domain = (payload.sender_domain as string) || '';
  const company = (payload.current_company as string) || '';
  if (!domain) return company || null;
  return company ? `${domain} → ${company}` : domain;
};

/**
 * Get secondary info from suggestion payload. Dispatch record (not a switch) so
 * the per-type `||` fallback chains live in their own function scopes and don't
 * inflate this function's complexity.
 */
function getSecondaryInfo(
  suggestion: Suggestion,
  t: (key: string, options?: Record<string, unknown>) => string
): string | null {
  const { payload, suggestionType } = suggestion;

  const handlers: Record<string, () => string | null> = {
    contact: () =>
      (payload.email as string) ||
      (payload.job_title as string) ||
      (payload.jobTitle as string) ||
      (payload.title as string) ||
      (payload.company as string) ||
      null,
    company: () =>
      (payload.industry as string) || (payload.website as string) || null,
    email: () => (payload.type as string) || 'email',
    phone: () => (payload.type as string) || 'phone',
    // Story 56.3 — employment conflict: show extracted vs existing company + periods.
    relationship: () =>
      payload.kind === 'employment_conflict'
        ? employmentConflictSecondary(payload, t)
        : null,
    job_change: () => getJobChangeSecondaryInfo(payload),
  };

  return handlers[suggestionType]?.() ?? null;
}

/**
 * Story 56.3 — display year (or "Present" for an open/null end) from an
 * ISO-ish "YYYY" / "YYYY-MM" period boundary. Backend semantics (see
 * `employmentOverlap.ts`): a null `start` is unbounded past, a null `end`
 * is "open / still current".
 */
function displayPeriodBound(
  value: unknown,
  isEnd: boolean,
  t: (key: string) => string
): string {
  if (typeof value === 'string' && value.length >= 4) return value.slice(0, 4);
  return isEnd ? t('suggestions.present') : '?';
}

function formatPeriod(
  start: unknown,
  end: unknown,
  t: (key: string) => string
): string {
  return `${displayPeriodBound(start, false, t)}–${displayPeriodBound(end, true, t)}`;
}

/**
 * Story 56.3 — "extracted (period) ↔ existing (period)" evidence line for an
 * employment conflict, so AC4 shows the overlapping windows, not just names.
 */
function employmentConflictSecondary(
  payload: Record<string, unknown>,
  t: (key: string, options?: Record<string, unknown>) => string
): string {
  const extractedCompany = (payload.extracted_company_name as string) || '?';
  const existingCompany = (payload.existing_company_name as string) || '?';
  const extractedPeriod = formatPeriod(
    payload.period_start,
    payload.period_end,
    t
  );
  const existingPeriod = formatPeriod(
    payload.existing_period_start,
    payload.existing_period_end,
    t
  );
  return t('suggestions.employmentConflictEvidence', {
    extractedCompany,
    extractedPeriod,
    existingCompany,
    existingPeriod,
  });
}

export const SuggestionCard = ({
  suggestion,
  onApprove,
  onDismiss,
  onDefer,
  isSelected = false,
  onSelect,
  isProcessing = false,
  className,
}: SuggestionCardProps) => {
  const { t } = useTranslation();
  const displayName = getDisplayName(suggestion, t);
  const secondaryInfo = getSecondaryInfo(suggestion, t);
  const icon = typeIcons[suggestion.suggestionType];
  const typeLabel = t(typeLabelKeys[suggestion.suggestionType]);
  const classificationLabelKey =
    suggestion.suggestionType === 'contact'
      ? getClassificationLabel(suggestion.payload)
      : null;
  const classificationLabel = classificationLabelKey
    ? t(classificationLabelKey)
    : null;

  return (
    <Card
      className={cn(
        'transition-all',
        isSelected && 'ring-2 ring-primary',
        suggestion.confidence < 0.6 &&
          'border-warning-200 dark:border-warning-800',
        className
      )}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            {onSelect && (
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => onSelect(suggestion.id)}
                className="h-4 w-4 rounded border-gray-300"
                aria-label={`Select ${displayName}`}
              />
            )}
            <div className="flex items-center gap-2 text-muted-foreground">
              {icon}
              <Badge variant="outline" className="text-xs">
                {typeLabel}
              </Badge>
              {classificationLabel && (
                <Badge variant="secondary" className="text-xs">
                  {classificationLabel}
                </Badge>
              )}
            </div>
          </div>
          <ConfidenceBadge confidence={suggestion.confidence} size="sm" />
        </div>
      </CardHeader>

      <CardContent className="pb-2">
        <h3 className="font-medium text-lg">{displayName}</h3>
        {secondaryInfo && (
          <p className="text-sm text-muted-foreground">{secondaryInfo}</p>
        )}
        {suggestion.sourceContext && (
          <p className="text-xs text-muted-foreground mt-1">
            {t('suggestions.source')}: {suggestion.sourceContext}
          </p>
        )}
      </CardContent>

      <CardFooter className="pt-2 gap-2">
        <Button
          variant="default"
          size="sm"
          onClick={() => onApprove(suggestion.id)}
          disabled={isProcessing}
          className="flex-1"
        >
          <svg
            className="h-4 w-4 mr-1"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M5 13l4 4L19 7"
            />
          </svg>
          {t('suggestions.approve')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onDismiss(suggestion.id)}
          disabled={isProcessing}
          className="flex-1"
        >
          <svg
            className="h-4 w-4 mr-1"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
          {t('suggestions.dismiss')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onDefer(suggestion.id)}
          disabled={isProcessing}
          aria-label={t('suggestions.defer')}
        >
          <svg
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </Button>
      </CardFooter>
    </Card>
  );
};
