// SPDX-License-Identifier: EUPL-1.2
import { useMemo } from 'react';
import type { DataTableColumnDef } from '../../ui/VirtualizedDataTable/tableFeatures';

import type { DisplayCompany } from './normalizeCompany';
import { SelectCell } from './cells/SelectCell';
import { NameCell } from './cells/NameCell';
import { IndustryCell } from './cells/IndustryCell';
import { ContactCountCell } from './cells/ContactCountCell';
import { WebsiteCell } from './cells/WebsiteCell';
import { ActionsCell } from './cells/ActionsCell';

interface UseCompaniesTableColumnsOptions {
  selectedIds: string[];
  onToggleSelection: (companyId: string) => void;
  onNavigate: (companyId: string) => void;
  onViewContacts: (company: { id: string; name: string }) => void;
  /** Row delete action; the menu item is omitted when not provided. */
  onDelete?: (company: DisplayCompany) => void;
  tCompanies: (key: string) => string;
  tContacts: (key: string) => string;
  /** Story 72.1: visible companies kept private from AI assistants (lock). */
  sensitiveIds?: ReadonlySet<string>;
}

const NO_SENSITIVE: ReadonlySet<string> = new Set();

/**
 * Build the column definitions for the companies VirtualizedDataTable.
 * Cell rendering is delegated to dedicated presentational components so this
 * hook only wires data + callbacks into each column.
 */
export function useCompaniesTableColumns({
  selectedIds,
  onToggleSelection,
  onNavigate,
  onViewContacts,
  onDelete,
  tCompanies,
  tContacts,
  sensitiveIds = NO_SENSITIVE,
}: UseCompaniesTableColumnsOptions): DataTableColumnDef<DisplayCompany>[] {
  return useMemo<DataTableColumnDef<DisplayCompany>[]>(
    () => [
      {
        id: 'select',
        header: '',
        cell: ({ row }) => (
          <SelectCell
            company={row.original}
            checked={selectedIds.includes(row.original.id)}
            onToggle={onToggleSelection}
          />
        ),
        enableSorting: false,
      },
      {
        id: 'name',
        accessorKey: 'name',
        header: tContacts('company'),
        cell: ({ row }) => (
          <NameCell
            company={row.original}
            onNavigate={onNavigate}
            sensitive={sensitiveIds.has(row.original.id)}
          />
        ),
      },
      {
        id: 'industry',
        accessorKey: 'industry',
        header: tCompanies('industry'),
        cell: ({ row }) => <IndustryCell company={row.original} />,
      },
      {
        id: 'contact_count',
        accessorKey: 'contact_count',
        header: tCompanies('contactsTab'),
        cell: ({ row }) => (
          <ContactCountCell
            company={row.original}
            onViewContacts={onViewContacts}
          />
        ),
      },
      {
        id: 'website',
        accessorKey: 'website',
        header: tCompanies('website'),
        cell: ({ row }) => <WebsiteCell company={row.original} />,
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <ActionsCell
            company={row.original}
            onNavigate={onNavigate}
            onViewContacts={onViewContacts}
            onDelete={onDelete}
          />
        ),
        enableSorting: false,
      },
    ],
    [
      selectedIds,
      onToggleSelection,
      onNavigate,
      onViewContacts,
      onDelete,
      tCompanies,
      tContacts,
      sensitiveIds,
    ]
  );
}
