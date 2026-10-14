// SPDX-License-Identifier: EUPL-1.2
/**
 * Row-selection and avatar column definitions for the contact table.
 *
 * Split out of `useContactTableColumns` to keep that file under the 500-line
 * limit enforced by `npm run check:components`. These two columns are the
 * self-contained ones -- they close over no page state beyond the translator.
 */
import type { DataTableColumnDef } from '../../ui/VirtualizedDataTable/tableFeatures';

import { Contact } from '../../types/contacts';
import { Avatar, AvatarImage, AvatarFallback } from '../ui';
import { getDisplayName, getInitials } from './contactTableFormatters';

/** Narrow shape of the accessibility translator this module needs. */
type AccessibilityTranslator = (
  key: string,
  options?: Record<string, unknown>
) => string;

/** Human label for a contact, used for the per-row checkbox aria-label. */
const selectionLabel = (contact: Contact): string =>
  [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim() ||
  contact.email ||
  contact.id;

export const buildSelectColumn = (
  tAccessibility: AccessibilityTranslator
): DataTableColumnDef<Contact> => ({
  id: 'select',
  header: ({ table }) => (
    <input
      data-testid="virtualized-contact-table-select-all"
      type="checkbox"
      aria-label={tAccessibility('selectAllContacts')}
      className="h-4 w-4 rounded border-border text-action-primary focus:ring-ring"
      // Use all-rows APIs — pagination is owned outside TanStack (no
      // rowPaginationFeature), so "page" selection would not match the
      // externally paginated slice and can mis-report header checked state.
      checked={table.getIsAllRowsSelected()}
      onChange={(e) => table.toggleAllRowsSelected(e.target.checked)}
    />
  ),
  cell: ({ row }) => (
    <input
      data-testid={`virtualized-contact-table-select-${row.original.id}`}
      type="checkbox"
      aria-label={tAccessibility('selectContact', {
        name: selectionLabel(row.original),
      })}
      className="h-4 w-4 rounded border-border text-action-primary focus:ring-ring"
      checked={row.getIsSelected()}
      onChange={(e) => row.toggleSelected(e.target.checked)}
    />
  ),
  enableSorting: false,
  enableHiding: false,
  size: 50,
});

export const buildAvatarColumn = (): DataTableColumnDef<Contact> => ({
  id: 'avatar',
  header: '',
  cell: ({ row }) => {
    const contact = row.original;
    return (
      <div
        className="cursor-pointer"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            e.stopPropagation();
            row.toggleSelected();
          }
        }}
      >
        <Avatar
          className="h-8 w-8"
          data-testid={`virtualized-contact-table-avatar-${contact.id}`}
        >
          <AvatarImage
            src={contact.avatarUrl || undefined}
            alt={getDisplayName(contact)}
          />
          <AvatarFallback className="text-xs bg-action-accent text-action-primary dark:bg-action-primary/20 dark:text-action-primary">
            {getInitials(contact)}
          </AvatarFallback>
        </Avatar>
      </div>
    );
  },
  enableSorting: false,
  size: 60,
});
