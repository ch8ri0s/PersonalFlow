// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordPicker (M9) — chips for the contacts and companies a task is for,
 * plus a search to add more. Names for chips come from the caller (already
 * resolved) so the picker stays presentational apart from the search.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Building2, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input, Label } from '../../ui';
import { searchClient } from '../../ipc/clients';
import type { RecordLabel } from '../../hooks/domain/useRecordLabels';

const SEARCH_DEBOUNCE_MS = 250;
const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 6;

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

function useRecordSearch(query: string, excludeIds: string[]) {
  const [results, setResults] = useState<RecordLabel[] | null>(null);
  const seq = useRef(0);
  const excludeKey = excludeIds.join('|');

  useEffect(() => {
    const trimmed = query.trim();
    const mine = ++seq.current;
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      let found: RecordLabel[] = [];
      try {
        const response = await searchClient.fullText({
          query: trimmed,
          entityTypes: ['Contact', 'Company'],
        });
        if (response.success && response.data) {
          found = response.data
            .filter(
              (e: { id: string; type: string }) =>
                (e.type === 'Contact' || e.type === 'Company') &&
                !excludeIds.includes(e.id)
            )
            .slice(0, MAX_RESULTS)
            .map((e: { id: string; type: string; name?: string }) => ({
              id: e.id,
              name: e.name ?? '',
              kind: e.type === 'Contact' ? 'contact' : 'company',
            }));
        }
      } catch {
        // Treated as no matches; the user can retry by typing.
      }
      if (mine === seq.current) setResults(found);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `excludeKey` is the stable identity of `excludeIds`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, excludeKey]);

  return results;
}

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
