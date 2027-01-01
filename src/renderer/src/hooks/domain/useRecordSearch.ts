// SPDX-License-Identifier: EUPL-1.2
/**
 * Debounced deterministic full-text search for record pickers (M9 task
 * records; Story 95.2 contact picker). Below `MIN_QUERY_LENGTH` no search
 * runs and the result is `null`; otherwise up to `MAX_RESULTS` records of the
 * requested types, minus `excludeIds`. A failed search reads as no matches.
 */
import { useEffect, useRef, useState } from 'react';
import { searchClient } from '../../ipc/clients';
import type { RecordLabel } from './useRecordLabels';

export const RECORD_SEARCH_DEBOUNCE_MS = 250;
export const RECORD_SEARCH_MIN_QUERY_LENGTH = 2;
export const RECORD_SEARCH_MAX_RESULTS = 6;

export type RecordSearchType = 'Contact' | 'Company';

const KIND_BY_TYPE: Record<RecordSearchType, RecordLabel['kind']> = {
  Contact: 'contact',
  Company: 'company',
};

export function useRecordSearch(
  query: string,
  excludeIds: readonly string[],
  entityTypes: readonly RecordSearchType[] = ['Contact', 'Company']
): RecordLabel[] | null {
  const [results, setResults] = useState<RecordLabel[] | null>(null);
  const seq = useRef(0);
  const excludeKey = excludeIds.join('|');
  const typesKey = entityTypes.join('|');

  useEffect(() => {
    const trimmed = query.trim();
    const mine = ++seq.current;
    if (trimmed.length < RECORD_SEARCH_MIN_QUERY_LENGTH) {
      setResults(null);
      return;
    }
    const types = typesKey.split('|') as RecordSearchType[];
    const excluded = new Set(excludeKey ? excludeKey.split('|') : []);
    const timer = setTimeout(async () => {
      let found: RecordLabel[] = [];
      try {
        const response = await searchClient.fullText({
          query: trimmed,
          entityTypes: types,
        });
        if (response.success && response.data) {
          found = response.data
            .filter(
              (e: { id: string; type: string }) =>
                (types as string[]).includes(e.type) && !excluded.has(e.id)
            )
            .slice(0, RECORD_SEARCH_MAX_RESULTS)
            .map((e: { id: string; type: string; name?: string }) => ({
              id: e.id,
              name: e.name ?? '',
              kind: KIND_BY_TYPE[e.type as RecordSearchType],
            }));
        }
      } catch {
        // Treated as no matches; the user can retry by typing.
      }
      if (mine === seq.current) setResults(found);
    }, RECORD_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, excludeKey, typesKey]);

  return results;
}
