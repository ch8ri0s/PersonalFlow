// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.3: opt-in diff + apply actions sub-hook.
 *
 * State machine for the "Check for updates" affordance and its preview
 * card. Extracted from the main `useLinkedInTabController` (and split
 * out per the same pattern as `useLinkedInTabSaveAndSearch.ts` from
 * Story 44.2) to keep both functions within the project's
 * `max-lines-per-function` budget.
 *
 * The state machine:
 *   idle           — no diff in flight; the "Check for updates" button
 *                    is the only entry point.
 *   checking       — `kg:linkedin-tab:check-updates` is in flight.
 *   preview        — diff returned; the preview card is rendered.
 *                    Empty diff = "Contact is up to date" preview.
 *   applying       — `kg:linkedin-tab:apply-diff` is in flight (the
 *                    user clicked Apply with at least one field on).
 *   selector-failure
 *                  — LinkedIn DOM was unreadable (AC3); inline error
 *                    shown until the user clicks Check again.
 *   error          — generic failure path (network / IPC); inline
 *                    error shown until the user clicks Check again.
 */
import { useCallback, useState } from 'react';
import type { TFunction } from 'i18next';
import { logger } from '../../../../utils/logger';
import {
  applyLinkedInDiff,
  checkLinkedInUpdates,
  type CheckLinkedInUpdatesDiagnostic,
  type LinkedInDiffEntry,
} from '../../../../ipc/operations/linkedinTabOperations';

export type CheckUpdatesState =
  | 'idle'
  | 'checking'
  | 'preview'
  | 'applying'
  | 'selector-failure'
  | 'error';

export type DiffField = 'company' | 'job_title' | 'headline' | 'location';

export interface CheckUpdatesActions {
  state: CheckUpdatesState;
  diff: LinkedInDiffEntry[];
  selectedFields: Set<DiffField>;
  errorMessage: string | null;
  /**
   * Populated on `selector-failure` state with the URL + per-field hits
   * + timestamp so the panel can render an actionable error and the
   * user can copy the payload for triage. `null` outside the failure
   * state.
   */
  diagnostic: CheckLinkedInUpdatesDiagnostic | null;
  handleCheckUpdates: () => Promise<void>;
  handleToggleField: (field: DiffField) => void;
  handleApplyDiff: () => Promise<void>;
  handleDismiss: () => Promise<void>;
}

export const useLinkedInTabCheckUpdates = (params: {
  contactId: string;
  t: TFunction;
  toastSuccess: (msg: string) => void;
  toastError: (msg: string) => void;
  /**
   * Fires after a successful apply OR no-changes dismiss; the parent
   * re-fetches the contact so the rest of the detail page reflects the
   * new employment + observation timestamp.
   */
  onContactRefreshed?: () => void;
}): CheckUpdatesActions => {
  const { contactId, t, toastSuccess, toastError, onContactRefreshed } = params;

  const [state, setState] = useState<CheckUpdatesState>('idle');
  const [diff, setDiff] = useState<LinkedInDiffEntry[]>([]);
  const [selectedFields, setSelectedFields] = useState<Set<DiffField>>(
    new Set()
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] =
    useState<CheckLinkedInUpdatesDiagnostic | null>(null);

  const handleCheckUpdates = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    setDiagnostic(null);
    setState('checking');
    try {
      const result = await checkLinkedInUpdates({ contactId });
      if (!result.success) {
        if (result.error === 'LINKEDIN_TAB_SELECTOR_FAILURE') {
          setState('selector-failure');
          setErrorMessage(t('linkedinTab.checkUpdates.errors.selectorFailure'));
          setDiagnostic(result.data?.diagnostic ?? null);
          return;
        }
        logger.error('LinkedInTab.checkUpdates failed', {
          error: result.error,
        });
        setState('error');
        setErrorMessage(t('linkedinTab.checkUpdates.errors.checkFailed'));
        return;
      }
      const next = result.data?.diff ?? [];
      setDiff(next);
      // Default-on: every changed field is preselected per AC5.
      setSelectedFields(new Set(next.map((d) => d.field)));
      setState('preview');
    } catch (error) {
      logger.error('LinkedInTab.checkUpdates threw', error as Error);
      setState('error');
      setErrorMessage(t('linkedinTab.checkUpdates.errors.checkFailed'));
    }
  }, [contactId, t]);

  const handleToggleField = useCallback((field: DiffField): void => {
    setSelectedFields((prev) => {
      const next = new Set(prev);
      if (next.has(field)) {
        next.delete(field);
      } else {
        next.add(field);
      }
      return next;
    });
  }, []);

  const handleApplyDiff = useCallback(async (): Promise<void> => {
    if (selectedFields.size === 0) return;
    setState('applying');
    setErrorMessage(null);
    try {
      const payload: {
        contactId: string;
        applyCompany?: string;
        applyJobTitle?: string;
        applyHeadline?: string;
        applyLocation?: string;
      } = { contactId };
      // Story 44.4: map each user-confirmed diff entry into the
      // corresponding apply* field on the IPC payload. The mapping is
      // 1-to-1 by `DiffField` discriminator — no field added here
      // without a matching change in the handler-side ApplyDiffParams.
      const FIELD_TO_PAYLOAD_KEY: Record<
        DiffField,
        'applyCompany' | 'applyJobTitle' | 'applyHeadline' | 'applyLocation'
      > = {
        company: 'applyCompany',
        job_title: 'applyJobTitle',
        headline: 'applyHeadline',
        location: 'applyLocation',
      };
      for (const entry of diff) {
        if (!selectedFields.has(entry.field) || entry.linkedin === null)
          continue;
        const key = FIELD_TO_PAYLOAD_KEY[entry.field];
        payload[key] = entry.linkedin;
      }
      const result = await applyLinkedInDiff(payload);
      if (!result.success) {
        logger.error('LinkedInTab.applyDiff failed', { error: result.error });
        toastError(t('linkedinTab.checkUpdates.errors.applyFailed'));
        setState('preview');
        return;
      }
      toastSuccess(t('linkedinTab.checkUpdates.toast.success'));
      onContactRefreshed?.();
      // Reset back to idle so the user can re-check if they want.
      setDiff([]);
      setSelectedFields(new Set());
      setState('idle');
    } catch (error) {
      logger.error('LinkedInTab.applyDiff threw', error as Error);
      toastError(t('linkedinTab.checkUpdates.errors.applyFailed'));
      setState('preview');
    }
  }, [
    contactId,
    diff,
    onContactRefreshed,
    selectedFields,
    t,
    toastError,
    toastSuccess,
  ]);

  const handleDismiss = useCallback(async (): Promise<void> => {
    // If the diff was empty, record the no-changes timestamp
    // observation (AC6). Otherwise just close the preview without
    // writing anything (AC9: no auto-save).
    //
    // Transition to `'applying'` BEFORE awaiting so a rapid double-
    // click of the Dismiss button doesn't dispatch a second concurrent
    // no-changes IPC: the second invocation sees state === 'applying'
    // and skips straight to the reset block.
    if (state === 'preview' && diff.length === 0) {
      setState('applying');
      try {
        const result = await applyLinkedInDiff({ contactId });
        if (result.success) {
          onContactRefreshed?.();
        } else {
          logger.warn('LinkedInTab.applyDiff no-changes observation failed', {
            error: result.error,
          });
        }
      } catch (error) {
        logger.warn('LinkedInTab.applyDiff no-changes observation threw', {
          error: (error as Error).message,
        });
      }
    }
    setDiff([]);
    setSelectedFields(new Set());
    setErrorMessage(null);
    setState('idle');
  }, [contactId, diff, onContactRefreshed, state]);

  return {
    state,
    diff,
    selectedFields,
    errorMessage,
    diagnostic,
    handleCheckUpdates,
    handleToggleField,
    handleApplyDiff,
    handleDismiss,
  };
};
