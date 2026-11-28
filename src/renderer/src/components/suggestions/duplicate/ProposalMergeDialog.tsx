// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — "Merge into existing": the proposal beside the existing
 * contact, one row per proposed field (name, email, company), each with a
 * checkbox to apply the proposed value.
 *
 * Defaults: name off; email on (added as an extra email, never replacing
 * one); company on only when the existing contact has no current company.
 * Confirm applies the ticked fields onto the existing contact and approves
 * the proposal; no new contact is created. Cancel changes nothing and the
 * proposal stays pending. A refusal is shown and nothing changes.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { suggestionClient } from '../../../ipc/clients';
import type { Suggestion } from '../../../hooks/ai/useSuggestions';
import type { DuplicateTarget } from './useDuplicateTarget';
import {
  proposedCompanyName,
  proposedEmail,
  proposedEmails,
  proposedJobTitle,
  proposedLinkedinUrl,
  proposedName,
  proposedNoteExcerpt,
  proposedPhones,
  proposedTags,
} from './proposalPayload';

export type MergeField = 'name' | 'email' | 'company';

export interface MergeRow {
  field: MergeField;
  proposed: string;
  existing: string | null;
  defaultChecked: boolean;
}

const FIELD_LABEL_KEYS: Record<MergeField, string> = {
  name: 'suggestions.duplicate.merge.fieldName',
  email: 'suggestions.duplicate.merge.fieldEmail',
  company: 'suggestions.duplicate.merge.fieldCompany',
};

const KNOWN_ERRORS = new Set([
  'NOT_PENDING_CONTACT',
  'NOT_FLAGGED_TARGET',
  'TARGET_NOT_FOUND',
  'NO_FIELDS',
  'EMAIL_OWNED_BY_OTHER',
]);

/** One row per field the proposal actually carries, with its default. */
export function buildMergeRows(
  payload: Record<string, unknown>,
  target: DuplicateTarget
): MergeRow[] {
  const rows: MergeRow[] = [];
  const name = proposedName(payload);
  if (name) {
    rows.push({
      field: 'name',
      proposed: name,
      existing: target.name || null,
      defaultChecked: false,
    });
  }
  const email = proposedEmail(payload);
  if (email) {
    rows.push({
      field: 'email',
      proposed: email,
      existing: target.emails.join(', ') || null,
      defaultChecked: true,
    });
  }
  const company = proposedCompanyName(payload);
  if (company) {
    rows.push({
      field: 'company',
      proposed: company,
      existing: target.currentCompany,
      defaultChecked: target.currentCompany === null,
    });
  }
  return rows;
}

/** Story 77.4: proposed details a merge does not carry over. */
export type NotMergedField =
  'extraEmails' | 'phones' | 'jobTitle' | 'tags' | 'linkedin' | 'note';

/**
 * Story 77.4: the details of an `add-contact` proposal that "Merge into
 * existing" drops (it applies name, one email and company only), so the
 * dialog can say so. Empty for a mailbox proposal.
 */
export function notMergedFields(
  payload: Record<string, unknown>
): NotMergedField[] {
  const present: Array<[NotMergedField, boolean]> = [
    ['extraEmails', proposedEmails(payload).length > 1],
    ['phones', proposedPhones(payload).length > 0],
    ['jobTitle', proposedJobTitle(payload) !== null],
    ['tags', proposedTags(payload).length > 0],
    ['linkedin', proposedLinkedinUrl(payload) !== null],
    ['note', proposedNoteExcerpt(payload) !== null],
  ];
  return present.filter(([, has]) => has).map(([field]) => field);
}

/** The "not merged" notice, or nothing. */
const NotMergedNotice = ({
  fields,
  name,
}: {
  fields: NotMergedField[];
  name: string;
}) => {
  const { t } = useTranslation();
  if (fields.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground" data-testid="merge-not-merged">
      {t('suggestions.duplicate.merge.notMerged', {
        fields: fields
          .map((f) => t(`suggestions.duplicate.merge.notMergedFields.${f}`))
          .join(', '),
        name,
      })}
    </p>
  );
};

type CheckedFields = Record<MergeField, boolean>;

/** The rows' checkbox table (proposed beside existing). */
const MergeRowsTable = ({
  rows,
  checked,
  onToggle,
  disabled,
}: {
  rows: MergeRow[];
  checked: CheckedFields;
  onToggle: (field: MergeField, value: boolean) => void;
  disabled: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-1 font-medium">
            {t('suggestions.duplicate.merge.columnApply')}
          </th>
          <th className="py-1 font-medium">
            {t('suggestions.duplicate.merge.columnField')}
          </th>
          <th className="py-1 font-medium">
            {t('suggestions.duplicate.merge.columnProposed')}
          </th>
          <th className="py-1 font-medium">
            {t('suggestions.duplicate.merge.columnExisting')}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.field} data-testid={`merge-row-${row.field}`}>
            <td className="py-1 pr-2">
              <Checkbox
                checked={checked[row.field]}
                onCheckedChange={(value) => onToggle(row.field, value === true)}
                disabled={disabled}
                aria-label={t('suggestions.duplicate.merge.applyField', {
                  field: t(FIELD_LABEL_KEYS[row.field]),
                })}
              />
            </td>
            <td className="py-1 pr-2">{t(FIELD_LABEL_KEYS[row.field])}</td>
            <td className="py-1 pr-2">
              {row.proposed}
              {row.field === 'email' && (
                <span className="block text-xs text-muted-foreground">
                  {t('suggestions.duplicate.merge.emailHint')}
                </span>
              )}
              {row.field === 'company' && row.existing && (
                <span
                  className="block text-xs text-warning-700 dark:text-warning-300"
                  data-testid="merge-company-replaces"
                >
                  {t('suggestions.duplicate.merge.replacesEmployer', {
                    name: row.existing,
                  })}
                </span>
              )}
            </td>
            <td className="py-1 text-muted-foreground">
              {row.existing ?? t('suggestions.duplicate.merge.none')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

/** Error copy for a refused or failed merge. */
function mergeErrorKey(code: unknown): string {
  return typeof code === 'string' && KNOWN_ERRORS.has(code)
    ? `suggestions.duplicate.merge.errors.${code}`
    : 'suggestions.duplicate.merge.errors.generic';
}

/** Checkbox state, the confirm call and its error. */
function useProposalMerge(args: {
  suggestion: Suggestion;
  target: DuplicateTarget;
  rows: MergeRow[];
  onDone: () => void;
}) {
  const { suggestion, target, rows, onDone } = args;
  const { t } = useTranslation();
  const [checked, setChecked] = useState<CheckedFields>(() => ({
    name: rows.some((r) => r.field === 'name' && r.defaultChecked),
    email: rows.some((r) => r.field === 'email' && r.defaultChecked),
    company: rows.some((r) => r.field === 'company' && r.defaultChecked),
  }));
  const [isMerging, setIsMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (field: MergeField, value: boolean) =>
    setChecked((prev) => ({ ...prev, [field]: value }));

  const confirm = async () => {
    setIsMerging(true);
    setError(null);
    try {
      const result = await suggestionClient.mergeIntoExisting({
        suggestionId: suggestion.id,
        targetEntityId: target.id,
        fields: Object.fromEntries(
          rows.map((r) => [r.field, checked[r.field]])
        ),
      });
      if (result.success) {
        onDone();
        return;
      }
      setError(t(mergeErrorKey(result.code)));
    } catch {
      setError(t(mergeErrorKey(undefined)));
    } finally {
      setIsMerging(false);
    }
  };

  return {
    checked,
    toggle,
    confirm,
    isMerging,
    error,
    anyChecked: rows.some((r) => checked[r.field]),
  };
}

export interface ProposalMergeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suggestion: Suggestion;
  target: DuplicateTarget;
}

export const ProposalMergeDialog = ({
  open,
  onOpenChange,
  suggestion,
  target,
}: ProposalMergeDialogProps) => {
  const { t } = useTranslation();
  const rows = buildMergeRows(suggestion.payload, target);
  const merge = useProposalMerge({
    suggestion,
    target,
    rows,
    onDone: () => onOpenChange(false),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="proposal-merge-dialog">
        <DialogHeader>
          <DialogTitle>{t('suggestions.duplicate.merge.title')}</DialogTitle>
          <DialogDescription>
            {t('suggestions.duplicate.merge.description', {
              name: target.name || t('suggestions.duplicate.unknownContact'),
            })}
          </DialogDescription>
        </DialogHeader>
        <MergeRowsTable
          rows={rows}
          checked={merge.checked}
          onToggle={merge.toggle}
          disabled={merge.isMerging}
        />
        <NotMergedNotice
          fields={notMergedFields(suggestion.payload)}
          name={target.name || t('suggestions.duplicate.unknownContact')}
        />
        {merge.error && (
          <p role="alert" className="text-sm text-destructive">
            {merge.error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={merge.isMerging}
          >
            {t('suggestions.duplicate.merge.cancel')}
          </Button>
          <Button
            onClick={merge.confirm}
            disabled={merge.isMerging || !merge.anyChecked}
          >
            {merge.isMerging
              ? t('suggestions.duplicate.merge.merging')
              : t('suggestions.duplicate.merge.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
