// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordPicker (M9) — chips for the contacts and companies a task is for,
 * plus a search to add more. Names for chips come from the caller (already
 * resolved) so the picker stays presentational apart from the search.
 */
import React, { useState } from 'react';
import { Building2, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input, Label } from '../../ui';
import type { RecordLabel } from '../../hooks/domain/useRecordLabels';
import { useRecordSearch } from '../../hooks/domain/useRecordSearch';

export interface RecordPickerProps {
  selected: RecordLabel[];
  onAdd: (label: RecordLabel) => void;
  onRemove: (id: string) => void;
}

const KindIcon: React.FC<{ kind: RecordLabel['kind'] }> = ({ kind }) =>
  kind === 'contact' ? (
    <Users className="h-3.5 w-3.5" aria-hidden="true" />
  ) : (
    <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
  );

export const RecordPicker: React.FC<RecordPickerProps> = ({
  selected,
  onAdd,
  onRemove,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const results = useRecordSearch(
    query,
    selected.map((s) => s.id)
  );

  return (
    <div className="space-y-2">
      <Label htmlFor="task-record-search">{t('tasks.composer.records')}</Label>

      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2" data-testid="task-record-chips">
          {selected.map((record) => (
            <li
              key={record.id}
              className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs"
            >
              <KindIcon kind={record.kind} />
              <span>{record.name}</span>
              <button
                type="button"
                className="rounded-full p-0.5 hover:bg-background"
                onClick={() => onRemove(record.id)}
                aria-label={t('tasks.composer.removeRecord', {
                  name: record.name,
                })}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Input
        id="task-record-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={t('tasks.composer.recordSearchLabel')}
        placeholder={t('tasks.composer.recordSearchPlaceholder')}
        autoComplete="off"
      />

      {results !== null &&
        (results.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t('tasks.composer.noRecordMatches')}
          </p>
        ) : (
          <ul
            aria-label={t('tasks.composer.recordResults')}
            className="max-h-40 overflow-y-auto rounded-md border"
          >
            {results.map((record) => (
              <li key={record.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    onAdd(record);
                    setQuery('');
                  }}
                >
                  <KindIcon kind={record.kind} />
                  {record.name}
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
};

export default RecordPicker;
