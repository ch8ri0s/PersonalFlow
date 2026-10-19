// SPDX-License-Identifier: EUPL-1.2
/**
 * History of one custom field on one contact (typed records slice 1b).
 * Reads `kg:history:field` (ADR-0048 `field_update` rows, newest first).
 * Select values render as option titles; a missing value as "(cleared)".
 */
import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui';
import { useTranslation } from '../../hooks';
import { historyClient } from '../../ipc/clients';
import type {
  AttributeDefinitionRecord,
  FieldChangeRecord,
  RecordValue,
} from '../../ipc/operations/recordsOperations';

export interface FieldHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attribute: AttributeDefinitionRecord;
  contactId: string;
}

export function displayRecordValue(
  attribute: AttributeDefinitionRecord,
  value: RecordValue
): string {
  if (value === null) return '';
  if (attribute.fieldType === 'select') {
    return (
      attribute.options.find((o) => o.id === value)?.title ?? String(value)
    );
  }
  return String(value);
}

export const FieldHistoryDialog: React.FC<FieldHistoryDialogProps> = ({
  open,
  onOpenChange,
  attribute,
  contactId,
}) => {
  const { t } = useTranslation();
  const [changes, setChanges] = useState<FieldChangeRecord[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setChanges(null);
    void historyClient
      .field({ entityId: contactId, field: `attr:${attribute.id}` })
      .then((result) => {
        if (!cancelled) setChanges(result.success ? (result.data ?? []) : []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, contactId, attribute.id]);

  const title = t('records.value.history', { field: attribute.title });
  const show = (value: RecordValue) =>
    value === null
      ? t('records.value.cleared')
      : displayRecordValue(attribute, value);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>
        {changes?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('records.value.noHistory')}
          </p>
        )}
        {changes && changes.length > 0 && (
          <ul className="space-y-2 text-sm">
            {changes.map((change) => (
              <li key={change.id} className="flex justify-between gap-4">
                <span>
                  {show(change.oldValue)} → {show(change.newValue)}
                </span>
                <time
                  dateTime={change.observedAt}
                  className="text-muted-foreground"
                >
                  {new Date(change.observedAt).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
};
