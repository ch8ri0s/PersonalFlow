// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.3 — Check-for-updates affordance + diff preview card.
 *
 * Extracted from `LinkedInTab.tsx` to keep that file within the
 * project's `max-lines` budget and to keep this component's
 * cognitive complexity scoped to one concern.
 */
import React from 'react';
import type { TFunction } from 'i18next';
import { AlertCircle, ClipboardCopy, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '../../../../ui';
import { useToast } from '../../../../hooks/app/useToast';
import type {
  CheckLinkedInUpdatesDiagnostic,
  LinkedInDiffEntry,
} from '../../../../ipc/operations/linkedinTabOperations';
import type {
  CheckUpdatesState,
  DiffField,
} from './useLinkedInTabCheckUpdates';
import { LINKEDIN_PROFILE_URL_PATTERN } from './linkedinProfileUrlPattern';

export interface CheckUpdatesPanelProps {
  state: CheckUpdatesState;
  diff: LinkedInDiffEntry[];
  selectedFields: Set<DiffField>;
  errorMessage: string | null;
  /**
   * Diagnostic payload returned by the backend on
   * `LINKEDIN_TAB_SELECTOR_FAILURE`. Surfaced in the failure UI so the
   * user can copy URL + per-field hits for triage.
   */
  diagnostic: CheckLinkedInUpdatesDiagnostic | null;
  currentUrl: string | null;
  onCheck: () => void;
  onToggleField: (field: DiffField) => void;
  onApply: () => void;
  onDismiss: () => void;
  t: TFunction;
}

interface SelectorFailureDiagnosticProps {
  diagnostic: CheckLinkedInUpdatesDiagnostic;
  t: TFunction;
}

const SelectorFailureDiagnostic: React.FC<SelectorFailureDiagnosticProps> = ({
  diagnostic,
  t,
}) => {
  const toast = useToast();
  const handleCopy = async (): Promise<void> => {
    try {
      await globalThis.navigator.clipboard.writeText(
        JSON.stringify(diagnostic, null, 2)
      );
      toast.success(t('linkedinTab.checkUpdates.errors.diagnosticCopied'));
    } catch {
      toast.error(t('linkedinTab.checkUpdates.errors.diagnosticCopyFailed'));
    }
  };
  return (
    <div
      className="mt-2 rounded border border-border bg-muted/40 p-2 text-xs text-muted-foreground"
      data-testid="linkedin-tab-check-updates-diagnostic"
    >
      <p className="break-all font-mono">{diagnostic.url || '—'}</p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => void handleCopy()}
        className="mt-1"
        data-testid="linkedin-tab-check-updates-copy-diagnostic"
      >
        <ClipboardCopy className="mr-2 h-3 w-3" aria-hidden="true" />
        {t('linkedinTab.checkUpdates.copyDiagnostic')}
      </Button>
    </div>
  );
};

interface CheckButtonRowProps {
  onProfileUrl: boolean;
  isChecking: boolean;
  hasInlineError: boolean;
  errorMessage: string | null;
  onCheck: () => void;
  t: TFunction;
}

const CheckButtonRow: React.FC<CheckButtonRowProps> = ({
  onProfileUrl,
  isChecking,
  hasInlineError,
  errorMessage,
  onCheck,
  t,
}) => (
  <div className="flex items-start gap-3">
    <Button
      type="button"
      variant="default"
      size="sm"
      onClick={onCheck}
      disabled={isChecking || !onProfileUrl}
      title={
        onProfileUrl
          ? undefined
          : t('linkedinTab.checkUpdates.disabled.notProfile')
      }
      data-testid="linkedin-tab-check-updates-button"
    >
      {isChecking ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
      )}
      {t('linkedinTab.checkUpdates.cta')}
    </Button>
    {hasInlineError && errorMessage && (
      <div
        role="alert"
        className="flex items-start gap-2 text-sm text-destructive"
        data-testid="linkedin-tab-check-updates-error"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        <span>{errorMessage}</span>
      </div>
    )}
  </div>
);

interface DiffRowProps {
  entry: LinkedInDiffEntry;
  selected: boolean;
  isApplying: boolean;
  onToggle: (field: DiffField) => void;
  t: TFunction;
}

const DiffRow: React.FC<DiffRowProps> = ({
  entry,
  selected,
  isApplying,
  onToggle,
  t,
}) => {
  // Story 44.4: 4 supported fields. Mapping kept centralised so adding
  // a future field is one entry, not a new if/else branch.
  const fieldLabelKey: Record<typeof entry.field, string> = {
    company: 'linkedinTab.checkUpdates.preview.fieldCompany',
    job_title: 'linkedinTab.checkUpdates.preview.fieldJobTitle',
    headline: 'linkedinTab.checkUpdates.preview.fieldHeadline',
    location: 'linkedinTab.checkUpdates.preview.fieldLocation',
  };
  const fieldLabel = t(fieldLabelKey[entry.field]);
  return (
    <div
      className="flex items-start gap-3"
      data-testid={`linkedin-tab-diff-row-${entry.field}`}
    >
      <input
        id={`linkedin-tab-diff-toggle-${entry.field}`}
        type="checkbox"
        checked={selected}
        onChange={() => onToggle(entry.field)}
        disabled={isApplying}
        className="mt-1"
      />
      <div className="flex-1">
        <label
          htmlFor={`linkedin-tab-diff-toggle-${entry.field}`}
          className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {fieldLabel}
        </label>
        <dt className="mt-1 text-xs text-muted-foreground">
          {t('linkedinTab.checkUpdates.preview.currentLabel')}
        </dt>
        <dd className="break-all text-sm">{entry.stored ?? '—'}</dd>
        <dt className="mt-1 text-xs text-muted-foreground">
          {t('linkedinTab.checkUpdates.preview.linkedinLabel')}
        </dt>
        <dd className="break-all text-sm font-medium">
          {entry.linkedin ?? '—'}
        </dd>
      </div>
    </div>
  );
};

interface PreviewBodyProps {
  diff: LinkedInDiffEntry[];
  selectedFields: Set<DiffField>;
  isApplying: boolean;
  onToggleField: (field: DiffField) => void;
  onApply: () => void;
  onDismiss: () => void;
  t: TFunction;
}

const PreviewBody: React.FC<PreviewBodyProps> = ({
  diff,
  selectedFields,
  isApplying,
  onToggleField,
  onApply,
  onDismiss,
  t,
}) => {
  const applyDisabled = isApplying || selectedFields.size === 0;
  const applyDisabledHint =
    selectedFields.size === 0
      ? t('linkedinTab.checkUpdates.preview.applyDisabled')
      : undefined;
  return (
    <div
      className="mt-2 flex flex-col gap-3 rounded-md border border-border bg-card p-3"
      aria-labelledby="linkedin-tab-check-updates-title"
      data-testid="linkedin-tab-check-updates-preview"
    >
      <h3
        id="linkedin-tab-check-updates-title"
        className="text-sm font-semibold"
      >
        {t('linkedinTab.checkUpdates.preview.title')}
      </h3>
      {diff.length === 0 ? (
        <p
          className="text-sm text-muted-foreground"
          data-testid="linkedin-tab-check-updates-up-to-date"
        >
          {t('linkedinTab.checkUpdates.preview.upToDate')}
        </p>
      ) : (
        <dl className="flex flex-col gap-3 text-sm">
          {diff.map((entry) => (
            <DiffRow
              key={entry.field}
              entry={entry}
              selected={selectedFields.has(entry.field)}
              isApplying={isApplying}
              onToggle={onToggleField}
              t={t}
            />
          ))}
        </dl>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          disabled={isApplying}
          data-testid="linkedin-tab-check-updates-dismiss"
        >
          {t('linkedinTab.checkUpdates.preview.dismissCta')}
        </Button>
        {diff.length > 0 && (
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={onApply}
            disabled={applyDisabled}
            title={applyDisabledHint}
            data-testid="linkedin-tab-check-updates-apply"
          >
            {isApplying && (
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {t('linkedinTab.checkUpdates.preview.applyCta')}
          </Button>
        )}
      </div>
    </div>
  );
};

export const CheckUpdatesPanel: React.FC<CheckUpdatesPanelProps> = ({
  state,
  diff,
  selectedFields,
  errorMessage,
  diagnostic,
  currentUrl,
  onCheck,
  onToggleField,
  onApply,
  onDismiss,
  t,
}) => {
  const onProfileUrl =
    currentUrl !== null && LINKEDIN_PROFILE_URL_PATTERN.test(currentUrl);
  const isChecking = state === 'checking';
  const isApplying = state === 'applying';
  const showButton =
    state === 'idle' ||
    state === 'checking' ||
    state === 'error' ||
    state === 'selector-failure';
  const showPreview = state === 'preview' || state === 'applying';
  const hasInlineError = state === 'error' || state === 'selector-failure';

  return (
    <div
      className="border-t border-border bg-background/60 px-3 py-2"
      data-testid="linkedin-tab-check-updates"
    >
      {showButton && (
        <CheckButtonRow
          onProfileUrl={onProfileUrl}
          isChecking={isChecking}
          hasInlineError={hasInlineError}
          errorMessage={errorMessage}
          onCheck={onCheck}
          t={t}
        />
      )}
      {state === 'selector-failure' && diagnostic && (
        <SelectorFailureDiagnostic diagnostic={diagnostic} t={t} />
      )}
      {showPreview && (
        <PreviewBody
          diff={diff}
          selectedFields={selectedFields}
          isApplying={isApplying}
          onToggleField={onToggleField}
          onApply={onApply}
          onDismiss={onDismiss}
          t={t}
        />
      )}
    </div>
  );
};
