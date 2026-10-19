// SPDX-License-Identifier: EUPL-1.2
/**
 * Page state for the typed-records toolbar (slice 1b): the field registry,
 * the builder rows, the applied filter and its matching contacts, and the
 * saved views. The contacts page reads `filterActive` / `filtered` to swap
 * the table into filter mode, like it does for text search.
 */
import { useCallback, useState } from 'react';
import type { FilterNodeInput } from '../../ipc/operations/recordsOperations';
import {
  fromFilterNode,
  toFilterNode,
  type FilterCondition,
  type MatchMode,
} from './recordFilterModel';
import {
  useRecordAttributes,
  useRecordFilterContacts,
  useRecordViews,
} from './recordHooks';

export function useTypedRecords() {
  const {
    attributes,
    error: attributesError,
    reload: reloadAttributes,
  } = useRecordAttributes();
  const views = useRecordViews();
  const [conditions, setConditions] = useState<FilterCondition[]>([]);
  const [match, setMatch] = useState<MatchMode>('and');
  const [applied, setApplied] = useState<FilterNodeInput | null>(null);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const filtered = useRecordFilterContacts(applied);

  const currentFilter = useCallback(
    () => toFilterNode(conditions, match, attributes),
    [conditions, match, attributes]
  );

  const apply = useCallback(() => setApplied(currentFilter()), [currentFilter]);

  const clear = useCallback(() => {
    setConditions([]);
    setMatch('and');
    setApplied(null);
    setActiveViewId(null);
  }, []);

  const selectView = useCallback(
    (viewId: string) => {
      const view = views.views.find((v) => v.id === viewId);
      if (!view) {
        clear();
        return;
      }
      const filter = view.config.filter ?? null;
      const rows = fromFilterNode(filter);
      setConditions(rows.conditions);
      setMatch(rows.match);
      setApplied(filter);
      setActiveViewId(view.id);
    },
    [views.views, clear]
  );

  const saveAs = useCallback(
    async (name: string) => {
      const filter = currentFilter();
      const view = await views.create(name, { filter });
      setApplied(filter);
      setActiveViewId(view.id);
    },
    [currentFilter, views]
  );

  const save = useCallback(async () => {
    if (!activeViewId) return;
    const filter = currentFilter();
    await views.update(activeViewId, { filter });
    setApplied(filter);
  }, [activeViewId, currentFilter, views]);

  return {
    attributes,
    attributesError,
    reloadAttributes,
    conditions,
    setConditions,
    match,
    setMatch,
    apply,
    clear,
    filterActive: applied !== null,
    filtered,
    views: views.views,
    activeViewId,
    selectView,
    saveAs,
    save,
    createOpen,
    setCreateOpen,
  };
}

export type TypedRecordsState = ReturnType<typeof useTypedRecords>;
