// SPDX-License-Identifier: EUPL-1.2
/**
 * P3c — "Enrich with AI" panel for the LinkedIn tab.
 *
 * Read-only surface: a trigger button + a render of the LLM-extracted rich
 * profile (about, full experience history, skills) that the selector-based
 * Check-for-Updates flow can't see. Does not mutate the contact.
 */
import React from 'react';
import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../../ui';
import type { UseLinkedInEnrich } from './useLinkedInEnrich';
import type { EnrichedLinkedInExperience } from '../../../ipc/operations/linkedinTabOperations';
import type { CareerBackfillResult } from '../../../ipc/operations/intelligenceOperations';

interface LinkedInEnrichPanelProps {
  enrich: UseLinkedInEnrich;
  t: TFunction;
}

function errorKey(code: string | null): string {
  switch (code) {
    case 'LINKEDIN_TAB_SERVICE_UNAVAILABLE':
    case 'provider_unavailable':
      return 'linkedinTab.enrich.errors.providerUnavailable';
    case 'LINKEDIN_TAB_SELECTOR_FAILURE':
      return 'linkedinTab.enrich.errors.selectorFailure';
    default:
      return 'linkedinTab.enrich.errors.failed';
  }
}

function experienceLine(
  exp: EnrichedLinkedInExperience,
  present: string
): string {
  const dates = [exp.start_date, exp.is_current ? present : exp.end_date]
    .filter(Boolean)
    .join(' – ');
  return (
    [exp.title, exp.company].filter(Boolean).join(' · ') +
    (dates ? `  (${dates})` : '')
  );
}

/**
 * Story 56.3 code-review fix — build the applied-result status line from
 * proper i18next `_one`/`_other` plural forms (correct verb agreement)
 * instead of a single hardcoded "position(s)" string, and surface the
 * skipped/skippedCurrent/skippedNoCompany counts (computed + IPC-transported
 * but previously never shown) so a "0 positions added" result is
 * explainable rather than silent.
 */
function buildAppliedSummaryParts(
  result: CareerBackfillResult,
  t: TFunction
): string[] {
  const parts: string[] = [
    t('linkedinTab.enrich.appliedCreated', { count: result.created }),
  ];
  if (result.conflicts > 0) {
    parts.push(
      t('linkedinTab.enrich.appliedConflicts', { count: result.conflicts })
    );
  }
  if (result.skipped > 0) {
    parts.push(
      t('linkedinTab.enrich.appliedSkipped', { count: result.skipped })
    );
  }
  if (result.skippedCurrent > 0) {
    parts.push(
      t('linkedinTab.enrich.appliedSkippedCurrent', {
        count: result.skippedCurrent,
      })
    );
  }
  if (result.skippedNoCompany > 0) {
    parts.push(
      t('linkedinTab.enrich.appliedSkippedNoCompany', {
        count: result.skippedNoCompany,
      })
    );
  }
  return parts;
}

/** Story 56.3 — "add to career history" button + status line. */
const ApplyHistoryControl: React.FC<{
  applyState: UseLinkedInEnrich['applyState'];
  applyResult: UseLinkedInEnrich['applyResult'];
  onApply: () => Promise<void>;
  t: TFunction;
}> = ({ applyState, applyResult, onApply, t }) => {
  // Code-review fix — once conflicts are queued the button stays disabled
  // (re-applying the same profile isn't useful) but that used to dead-end
  // the flow: nothing told the user where to go next. Surface a minimal
  // link to the Suggestions Inbox when there's something to review there.
  const hasConflictsToReview =
    applyState === 'applied' && (applyResult?.conflicts ?? 0) > 0;

  return (
    <div className="mt-2 flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          // The hook owns error handling (sets applyState to 'error' on
          // failure) — a `.catch(() => {})` here was a redundant
          // silent-swallow on top of that.
          onClick={() => void onApply()}
          disabled={applyState === 'applying' || applyState === 'applied'}
          data-testid="linkedin-enrich-apply-history"
        >
          {t('linkedinTab.enrich.applyHistory')}
        </Button>
        <span
          className="text-xs text-muted-foreground"
          aria-live="polite"
          data-testid="linkedin-enrich-apply-status"
        >
          {applyState === 'applying' && t('linkedinTab.enrich.applying')}
          {applyState === 'applied' &&
            applyResult &&
            buildAppliedSummaryParts(applyResult, t).join('; ')}
          {applyState === 'error' && t('linkedinTab.enrich.applyError')}
        </span>
      </div>
      {hasConflictsToReview && (
        <Link
          to="/suggestions"
          className="text-xs text-primary underline w-fit"
          data-testid="linkedin-enrich-review-conflicts-link"
        >
          {t('linkedinTab.enrich.reviewConflictsHint')}
        </Link>
      )}
    </div>
  );
};

export const LinkedInEnrichPanel: React.FC<LinkedInEnrichPanelProps> = ({
  enrich,
  t,
}) => {
  const {
    state,
    profile,
    provider,
    errorCode,
    applyState,
    applyResult,
    applyCareerHistory,
  } = enrich;
  return (
    <div
      className="rounded-md border border-border p-3 space-y-3"
      data-testid="linkedin-enrich-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            enrich.enrich().catch(() => {});
          }}
          disabled={state === 'loading'}
          data-testid="linkedin-enrich-cta"
        >
          {t('linkedinTab.enrich.cta')}
        </Button>
        {state === 'loading' && (
          <span
            className="text-xs text-muted-foreground"
            data-testid="linkedin-enrich-loading"
          >
            {t('linkedinTab.enrich.loading')}
          </span>
        )}
        {state === 'success' && provider && (
          <span className="text-xs text-muted-foreground">
            {t('linkedinTab.enrich.providerLabel', { provider })}
          </span>
        )}
      </div>

      {state === 'error' && (
        <p
          role="alert"
          className="text-sm text-destructive"
          data-testid="linkedin-enrich-error"
        >
          {t(errorKey(errorCode))}
        </p>
      )}

      {state === 'success' && profile && (
        <div className="space-y-3 text-sm" data-testid="linkedin-enrich-result">
          {profile.headline && (
            <p className="font-medium text-foreground">{profile.headline}</p>
          )}
          {profile.about && (
            <section>
              <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                {t('linkedinTab.enrich.sections.about')}
              </h4>
              <p className="whitespace-pre-line text-foreground">
                {profile.about}
              </p>
            </section>
          )}
          {profile.experiences.length > 0 && (
            <section>
              <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                {t('linkedinTab.enrich.sections.experience')}
              </h4>
              <ul
                className="list-disc pl-4"
                data-testid="linkedin-enrich-experiences"
              >
                {profile.experiences.map((exp, i) => (
                  <li key={`${exp.company}-${i}`} className="text-foreground">
                    {experienceLine(exp, t('linkedinTab.enrich.present'))}
                  </li>
                ))}
              </ul>
              {/* Story 56.3 — persist the extracted history as dated works_at */}
              <ApplyHistoryControl
                applyState={applyState}
                applyResult={applyResult}
                onApply={applyCareerHistory}
                t={t}
              />
            </section>
          )}
          {profile.skills.length > 0 && (
            <section>
              <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                {t('linkedinTab.enrich.sections.skills')}
              </h4>
              <p className="text-foreground">{profile.skills.join(', ')}</p>
            </section>
          )}
          {!profile.headline &&
            !profile.about &&
            profile.experiences.length === 0 &&
            profile.skills.length === 0 && (
              <p className="text-muted-foreground">
                {t('linkedinTab.enrich.empty')}
              </p>
            )}
        </div>
      )}
    </div>
  );
};
