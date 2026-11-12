// SPDX-License-Identifier: EUPL-1.2
/**
 * useRecordLabels (M9) — names and kinds for the contacts and companies a
 * task links to. Each id is fetched once; ids that are not a contact or a
 * company are ignored. A failed lookup leaves the labels as they were (the
 * row then falls back to a generic label).
 */
import { useEffect, useRef, useState } from 'react';
import { kgEntityClient } from '../../ipc/clients';

export interface RecordLabel {
  id: string;
  name: string;
  kind: 'contact' | 'company';
}

const KIND_BY_TYPE: Record<string, RecordLabel['kind']> = {
  Contact: 'contact',
  Company: 'company',
};

/** Code-point order (like the default sort): a stable key in every locale. */
function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function useRecordLabels(ids: string[]): Map<string, RecordLabel> {
  const [labels, setLabels] = useState<Map<string, RecordLabel>>(new Map());
  const requested = useRef<Set<string>>(new Set());
  const mounted = useRef(true);
  const key = [...new Set(ids)].sort(byCodePoint).join('|');

  useEffect(() => {
    const missing = [...new Set(ids)].filter(
      (id) => !requested.current.has(id)
    );
    if (missing.length === 0) return;
    missing.forEach((id) => requested.current.add(id));

    void (async () => {
      try {
        const result = await kgEntityClient.getBatch({ ids: missing });
        if (!mounted.current || !result.success || !result.data) return;
        const found = new Map<string, RecordLabel>();
        for (const entity of result.data) {
          const kind = KIND_BY_TYPE[entity.type];
          if (kind) {
            found.set(entity.id, {
              id: entity.id,
              name: entity.name ?? '',
              kind,
            });
          }
        }
        setLabels((previous) => new Map([...previous, ...found]));
      } catch {
        // Labels are decoration; the row falls back to a generic label.
      }
    })();
    // `key` is the stable identity of `ids`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return labels;
}
