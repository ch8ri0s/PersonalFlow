// SPDX-License-Identifier: EUPL-1.2
/**
 * One custom-field cell in the contacts table (typed records slice 1b).
 *
 * Edits in place — a native select for select fields, an input for text /
 * number / date that commits on blur or Enter — and opens the field history.
 * `onSet(null)` clears the value. Unchanged input commits nothing.
 */
import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { Button, Input } from '../../ui';
import { useTranslation } from '../../hooks';
import type {
  AttributeDefinitionRecord,
  RecordValue,
} from '../../ipc/operations/recordsOperations';
import { FieldHistoryDialog } from './FieldHistoryDialog';
import { NATIVE_SELECT_CLASS } from './recordStyles';

export interface RecordValueCellProps {
  attribute: AttributeDefinitionRecord;
  contactId: string;
  value: RecordValue;
  onSet: (value: RecordValue) => Promise<void>;
}

const INPUT_TYPE = { text: 'text', number: 'number', date: 'date' } as const;

function parseDraft(
  attribute: AttributeDefinitionRecord,
  draft: string
): RecordValue {
  const trimmed = draft.trim();
  if (trimmed === '') return null;
  return attribute.fieldType === 'number' ? Number(trimmed) : trimmed;
}

export const RecordValueCell: React.FC<RecordValueCellProps> = ({
  attribute,
  contactId,
  value,
  onSet,
}) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const label = t('records.value.edit', { field: attribute.title });

  useEffect(() => {
    setDraft(value === null ? '' : String(value));
  }, [value]);

  const commit = async (next: RecordValue) => {
    if (next === value) return;
    setError(null);
    try {
      await onSet(next);
    } catch (e) {
      setError(
        t('records.value.failed', {
          error: e instanceof Error ? e.message : String(e),
        })
      );
    }
  };

  const editor =
    attribute.fieldType === 'select' ? (
      <select
        aria-label={label}
        className={NATIVE_SELECT_CLASS}
        value={value === null ? '' : String(value)}
        onChange={(e) =>
          void commit(e.target.value === '' ? null : e.target.value)
        }
      >
        <option value="">{t('records.value.empty')}</option>
        {attribute.options
          .filter((o) => o.isArchived === 0 || o.id === value)
          .map((option) => (
            <option key={option.id} value={option.id}>
              {option.title}
            </option>
          ))}
      </select>
    ) : (
      <Input
        aria-label={label}
        type={INPUT_TYPE[attribute.fieldType]}
        className="h-8"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit(parseDraft(attribute, draft))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void commit(parseDraft(attribute, draft));
        }}
      />
    );

  return (
    <div
      className="flex items-center gap-1"
      data-testid={`record-cell-${attribute.id}`}
    >
      {editor}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t('records.value.history', { field: attribute.title })}
        onClick={() => setHistoryOpen(true)}
      >
        <History className="h-4 w-4" aria-hidden="true" />
      </Button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      {historyOpen && (
        <FieldHistoryDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          attribute={attribute}
          contactId={contactId}
        />
      )}
    </div>
  );
};
