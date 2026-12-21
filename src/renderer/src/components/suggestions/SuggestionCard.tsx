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
import { typeIcons } from './SuggestionTypeIcons';
import { SuggestionSourceLine } from './SuggestionSourceLine';
import { DuplicateFlag } from './duplicate/DuplicateFlag';
import { ContactProposalFields } from './ContactProposalFields';
import {
  possibleDuplicateOf,
  proposedCompanyName,
} from './duplicate/proposalPayload';
import type { Suggestion, SuggestionType } from '../../hooks/ai/useSuggestions';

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
 * address (PII). No domain -> no domain evidence (`null`): a Story 59.3
 * standalone event also carries `current_company` (mirroring 55.6's payload
 * keys, see `LinkedInDmaJobChangeEmitter`) but has no `sender_domain` — this
 * must NOT fall back to a bare, redundant company name line when combined
 * with `getLinkedInDmaEvidence`'s own line below.
 */
const getDomainEvidence = (payload: Record<string, unknown>): string | null => {
  const domain = (payload.sender_domain as string) || '';
  if (!domain) return null;
  const company = (payload.current_company as string) || '';
  return company ? `${domain} → ${company}` : domain;
};

/**
 * Story 59.3 — evidence line for a `payload.linkedin_dma` block: a directly
 * observed LinkedIn company/position change, either on a standalone DMA
 * event or coalesced into a 55.6 hint. Company change takes priority when
 * both changed (a company change is the stronger signal); falls back to the
 * position-only i18n variant when only the title changed.
 */
const getLinkedInDmaEvidence = (
  payload: Record<string, unknown>,
  t: (key: string, options?: Record<string, unknown>) => string
): string | null => {
  const evidence = payload.linkedin_dma as
    | {
        old_company?: string | null;
        new_company?: string | null;
        old_position?: string | null;
        new_position?: string | null;
      }
    | undefined;
  if (!evidence) return null;

  // The evidence block always carries both new_company/new_position (the
  // diff's JobChange VO), even when only ONE of them actually changed — so
  // presence alone isn't "changed". Compare against the old value: a
  // position-only change still has a truthy new_company equal to
  // old_company, and must fall through to the position line, not repeat
  // "Acme → Acme".
  const companyChanged =
    Boolean(evidence.new_company) &&
    evidence.new_company !== evidence.old_company;
  if (companyChanged) {
    return t('suggestions.jobChangeLinkedInEvidence', {
      oldCompany: evidence.old_company || '?',
      newCompany: evidence.new_company,
    });
  }
  const positionChanged =
    Boolean(evidence.new_position) &&
    evidence.new_position !== evidence.old_position;
  if (positionChanged) {
    return t('suggestions.jobChangeLinkedInEvidencePosition', {
      oldPosition: evidence.old_position || '?',
      newPosition: evidence.new_position,
    });
  }
  return null;
};

/**
 * Story 55.6 + 59.3 combined evidence for a `job_change` suggestion. A
 * coalesced item can carry BOTH the original email-domain evidence and the
 * LinkedIn-DMA evidence — both lines are shown, joined with ' · ', keeping
 * the single-string `secondaryInfo` rendering mechanism unchanged.
 */
const getJobChangeSecondaryInfo = (
  payload: Record<string, unknown>,
  t: (key: string, options?: Record<string, unknown>) => string
): string | null => {
  const lines = [
    getDomainEvidence(payload),
    getLinkedInDmaEvidence(payload, t),
  ].filter((line): line is string => Boolean(line));
  return lines.length > 0 ? lines.join(' · ') : null;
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
      // An agent proposal's company is an object, shown on its own line.
      (typeof payload.company === 'string' ? payload.company : null) ||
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
    job_change: () => getJobChangeSecondaryInfo(payload, t),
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

/**
 * Story 77.2: a contact proposal's company (hinted or inferred) and, on a
 * pending or deferred card, its possible-duplicate flag — whose actions replace Approve
 * (Keep as new is the approve path).
 */
function contactProposalDetails(suggestion: Suggestion): {
  duplicateOf: string | null;
  companyName: string | null;
} {
  if (suggestion.suggestionType !== 'contact') {
    return { duplicateOf: null, companyName: null };
  }
  return {
    // Pending and deferred cards can both be approved, so both keep the flag.
    duplicateOf:
      suggestion.status === 'pending' || suggestion.status === 'deferred'
        ? possibleDuplicateOf(suggestion.payload)
        : null,
    companyName: proposedCompanyName(suggestion.payload),
  };
}

const ApproveButton = ({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <Button
      variant="default"
      size="sm"
      onClick={onClick}
      disabled={disabled}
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
  );
};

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
  const { duplicateOf, companyName } = contactProposalDetails(suggestion);

  return (
    <Card
      data-testid="suggestion-card"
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
        {companyName && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="suggestion-company"
          >
            {t('suggestions.duplicate.company', { company: companyName })}
          </p>
        )}
        {suggestion.suggestionType === 'contact' && (
          <ContactProposalFields payload={suggestion.payload} />
        )}
        <SuggestionSourceLine
          sourceContext={suggestion.sourceContext}
          payload={suggestion.payload}
        />
        {duplicateOf && (
          <DuplicateFlag
            suggestion={suggestion}
            targetId={duplicateOf}
            onKeepAsNew={onApprove}
            isProcessing={isProcessing}
          />
        )}
      </CardContent>

      <CardFooter className="pt-2 gap-2">
        {!duplicateOf && (
          <ApproveButton
            onClick={() => onApprove(suggestion.id)}
            disabled={isProcessing}
          />
        )}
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
