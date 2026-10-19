// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { DataTableColumnDef } from '../../ui/VirtualizedDataTable/tableFeatures';
import type { Contact } from '../../types/contacts';
import type { RelationshipStrength } from '../../ipc/operations/strengthOperations';
import { StrengthBadge } from '../RelationshipStrength/StrengthBadge';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Story 11.2: the contacts-table Strength column. `id: 'strength'` is the DB
 * order key forwarded to the server-side sort (strongest first, unscored last).
 * Sort only — there is deliberately no filter in this slice.
 */
export function buildStrengthColumn(
  t: Translate,
  strengthByContactId: ReadonlyMap<string, RelationshipStrength>
): DataTableColumnDef<Contact> {
  return {
    id: 'strength',
    header: t('relationshipStrength.column'),
    accessorFn: (contact) => strengthByContactId.get(contact.id)?.score ?? null,
    cell: ({ row }) => {
      const contact = row.original;
      const strength = strengthByContactId.get(contact.id);
      const testId = `virtualized-contact-table-strength-${contact.id}`;
      if (!strength) {
        const unscored = t('relationshipStrength.unscored');
        return (
          <div data-testid={testId} aria-label={unscored}>
            <span className="text-sm text-muted-foreground">{unscored}</span>
          </div>
        );
      }
      return (
        <div data-testid={testId}>
          <StrengthBadge strength={strength} />
        </div>
      );
    },
    size: 150,
  };
}
