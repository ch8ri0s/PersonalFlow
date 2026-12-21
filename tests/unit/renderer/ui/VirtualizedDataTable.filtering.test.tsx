/**
 * VirtualizedDataTable column-filter (search) coverage for TanStack Table v9.
 *
 * Companies and contacts share this table; CompaniesTable mocks it away, so
 * filter regressions must be pinned here against the real component.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { VirtualizedDataTable } from '../../../../src/renderer/src/ui/VirtualizedDataTable';
import type { DataTableColumnDef } from '../../../../src/renderer/src/ui/VirtualizedDataTable/tableFeatures';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en', changeLanguage: vi.fn() },
  }),
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

type Row = { id: string; name: string };

const columns: DataTableColumnDef<Row>[] = [
  { accessorKey: 'id', header: 'ID' },
  { accessorKey: 'name', header: 'Name' },
];

const data: Row[] = [
  { id: '1', name: 'Acme Corp' },
  { id: '2', name: 'Beta Industries' },
];

describe('VirtualizedDataTable - column filtering', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'kg', {
      value: {
        invoke: vi.fn().mockResolvedValue({ success: true, data: null }),
      },
      writable: true,
      configurable: true,
    });
  });

  it('excludes non-matching rows when searchColumn filter is applied', async () => {
    render(
      <VirtualizedDataTable
        data={data}
        columns={columns}
        searchColumn="name"
        searchPlaceholder="Search companies..."
        pagination={false}
        virtualized={false}
        getRowId={(row) => row.id}
      />
    );

    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Beta Industries')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Search companies...'), {
      target: { value: 'acme' },
    });

    await waitFor(() => {
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.queryByText('Beta Industries')).not.toBeInTheDocument();
    });
  });

  it('hands the term to onSearchTermChange and leaves the rows unfiltered (server-side search)', async () => {
    const onSearchTermChange = vi.fn();
    render(
      <VirtualizedDataTable
        data={data}
        columns={columns}
        searchColumn="name"
        searchPlaceholder="Search contacts..."
        onSearchTermChange={onSearchTermChange}
        pagination={false}
        virtualized={false}
        getRowId={(row) => row.id}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('Search contacts...'), {
      target: { value: 'acme' },
    });

    await waitFor(() => {
      expect(onSearchTermChange).toHaveBeenLastCalledWith('acme');
    });
    // The caller supplies the matching rows; the table must not drop any.
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Beta Industries')).toBeInTheDocument();
  });
});
