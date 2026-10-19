// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts-table columns for custom Contact fields (typed records slice 1b):
 * one column per live attribute, reading the visible rows' values in one
 * batched `kg:records:query` and writing through `kg:attribute:value:set`.
 * Sorting by a custom field arrives with the complete view builder.
 */
import React, { useMemo } from 'react';
import type { DataTableColumnDef } from '../../ui/VirtualizedDataTable/tableFeatures';
import type { AttributeDefinitionRecord } from '../../ipc/operations/recordsOperations';
import type { Contact } from '../../types/contacts';
import { useRecordValues } from './recordHooks';
import { RecordValueCell } from './RecordValueCell';

/** Insert custom-field columns before the row-actions column. */
export function withRecordColumns<T extends { id?: string }>(
  base: T[],
  extra: T[] | undefined
): T[] {
  if (!extra || extra.length === 0) return base;
  const actions = base.filter((c) => c.id === 'actions');
  return [...base.filter((c) => c.id !== 'actions'), ...extra, ...actions];
}

export function useRecordColumns(
  attributes: readonly AttributeDefinitionRecord[],
  rows: ReadonlyArray<{ id: string }>
): DataTableColumnDef<Contact>[] {
  const ids = useMemo(() => rows.map((r) => r.id), [rows]);
  const { values, setValue } = useRecordValues(ids);

  return useMemo(
    () =>
      attributes.map((attribute) => ({
        id: `attr:${attribute.id}`,
        header: attribute.title,
        enableSorting: false,
        cell: ({ row }: { row: { original: { id: string } } }) => {
          const contactId = row.original.id;
          return (
            <RecordValueCell
              attribute={attribute}
              contactId={contactId}
              value={values[contactId]?.[attribute.id] ?? null}
              onSet={(value) => setValue(contactId, attribute.id, value)}
            />
          );
        },
      })),
    [attributes, values, setValue]
  );
}
