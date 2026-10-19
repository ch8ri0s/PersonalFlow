// SPDX-License-Identifier: EUPL-1.2
/**
 * Data hooks for the typed-records UI (slice 1b), over the typed IPC
 * clients from slice 1a. Every hook is latest-wins: a slower, older response
 * never overwrites a newer one.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  attributeClient,
  attributeValueClient,
  kgEntityClient,
  recordsClient,
  viewClient,
} from '../../ipc/clients';
import type {
  AttributeDefinitionRecord,
  FilterNodeInput,
  RecordValue,
  SavedViewRecord,
  ViewConfigInput,
} from '../../ipc/operations/recordsOperations';
import type { Contact } from '../../types/contacts';

/** `kg:records:query` `in` accepts at most 100 values per clause. */
export const VALUE_CHUNK = 100;
/** One page of filtered contacts (`kg:records:query` limit cap). */
export const FILTER_PAGE = 200;

export type ValuesByContact = Record<string, Record<string, RecordValue>>;

function useLatest() {
  const seq = useRef(0);
  return useCallback(() => {
    seq.current += 1;
    const ticket = seq.current;
    return () => ticket === seq.current;
  }, []);
}

export function useRecordAttributes() {
  const [attributes, setAttributes] = useState<AttributeDefinitionRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const result = await attributeClient.list({ entityType: 'Contact' });
    if (result.success && result.data) {
      setAttributes(result.data);
      setError(null);
    } else {
      setError(result.error ?? 'unknown error');
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { attributes, error, reload };
}

export function useRecordValues(contactIds: readonly string[]) {
  const [values, setValues] = useState<ValuesByContact>({});
  const next = useLatest();
  const key = contactIds.join('\n');

  const load = useCallback(async () => {
    const ids = key === '' ? [] : key.split('\n');
    const isLatest = next();
    const chunks: string[][] = [];
    for (let start = 0; start < ids.length; start += VALUE_CHUNK) {
      chunks.push(ids.slice(start, start + VALUE_CHUNK));
    }
    // Chunks are independent and merged by contact id, so they load together.
    const results = await Promise.all(
      chunks.map((chunk) =>
        recordsClient.query({
          entityType: 'Contact',
          viewConfig: {
            filter: {
              field: { kind: 'builtin', name: 'id' },
              operator: 'in',
              value: chunk,
            },
          },
          limit: VALUE_CHUNK,
        })
      )
    );
    const merged: ValuesByContact = {};
    for (const result of results) {
      for (const row of result.data?.rows ?? []) merged[row.id] = row.values;
    }
    if (isLatest()) setValues(merged);
  }, [key, next]);

  useEffect(() => {
    void load();
  }, [load]);

  const setValue = useCallback(
    async (contactId: string, attributeId: string, value: RecordValue) => {
      const result = await attributeValueClient.set({
        entityId: contactId,
        values: { [attributeId]: value },
      });
      if (!result.success) throw new Error(result.error ?? 'unknown error');
      await load();
    },
    [load]
  );

  return { values, setValue, reload: load };
}

interface FilteredContacts {
  contacts: Contact[];
  total: number;
  loading: boolean;
  error: string | null;
}

const IDLE: FilteredContacts = {
  contacts: [],
  total: 0,
  loading: false,
  error: null,
};

export function useRecordFilterContacts(
  filter: FilterNodeInput | null
): FilteredContacts {
  const [state, setState] = useState<FilteredContacts>(IDLE);
  const next = useLatest();
  const key = filter ? JSON.stringify(filter) : '';

  useEffect(() => {
    const isLatest = next();
    if (key === '') {
      setState(IDLE);
      return;
    }
    setState((prev) => ({ ...prev, loading: true, error: null }));
    void (async () => {
      const query = await recordsClient.query({
        entityType: 'Contact',
        viewConfig: { filter: JSON.parse(key) as FilterNodeInput },
        limit: FILTER_PAGE,
      });
      if (!query.success || !query.data) {
        if (isLatest())
          setState({ ...IDLE, error: query.error ?? 'unknown error' });
        return;
      }
      const ids = query.data.rows.map((row) => row.id);
      const batch =
        ids.length > 0 ? await kgEntityClient.getBatch({ ids }) : null;
      const contacts = (batch?.data ?? []) as Contact[];
      if (isLatest()) {
        setState({
          contacts,
          total: query.data.total,
          loading: false,
          error: null,
        });
      }
    })();
  }, [key, next]);

  return state;
}

async function unwrap<T>(
  promise: Promise<{ success: boolean; data?: T; error?: string }>
): Promise<T> {
  const result = await promise;
  if (!result.success || result.data === undefined) {
    throw new Error(result.error ?? 'unknown error');
  }
  return result.data;
}

export function useRecordViews() {
  const [views, setViews] = useState<SavedViewRecord[]>([]);
  const reload = useCallback(async () => {
    const result = await viewClient.list({ entityType: 'Contact' });
    if (result.success && result.data) setViews(result.data);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const create = useCallback(
    async (name: string, config: ViewConfigInput) => {
      const view = await unwrap(
        viewClient.create({ entityType: 'Contact', name, config })
      );
      await reload();
      return view;
    },
    [reload]
  );
  const update = useCallback(
    async (id: string, config: ViewConfigInput) => {
      const view = await unwrap(viewClient.update({ id, patch: { config } }));
      await reload();
      return view;
    },
    [reload]
  );
  return { views, create, update, reload };
}
