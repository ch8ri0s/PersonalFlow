// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.5 — "Last interaction" contact-list column.
 *
 * Verifies the column exists with the DB order id `last_interaction`, and that
 * its cell conveys recency by TEXT + aria-label (never color alone): the type
 * label differs for email vs meeting, and never-interacted shows the empty
 * "no interaction" display. Renders the cell directly (it only reads
 * `row.original`), so no full table/virtualizer setup is needed.
 */
import { vi } from 'vitest';
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';

// Mock the translation hook: return keys with {{date}} interpolated so the test
// asserts on the resolved label without loading real i18n resources.
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tContacts: (key: string, params?: Record<string, unknown>) => {
      const dict: Record<string, string> = {
        lastInteraction: 'Last interaction',
        noInteraction: 'No interaction',
        interactionEmailedOn: 'Emailed {{date}}',
        interactionMetOn: 'Met {{date}}',
        interactionOn: 'Interacted {{date}}',
      };
      let out = dict[key] ?? key;
      if (params?.date) out = out.replace('{{date}}', String(params.date));
      return out;
    },
    tAccessibility: (key: string) => key,
  }),
}));

import { useContactTableColumns } from '../../../../src/renderer/src/components/ContactTable/useContactTableColumns';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

const baseContact = (over: Partial<Contact>): Contact =>
  ({
    id: 'c1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    ...over,
  }) as Contact;

function getColumns() {
  const { result } = renderHook(
    () =>
      useContactTableColumns({
        navigate: vi.fn(),
        deleteContact: vi.fn(),
        trackContactView: vi.fn(),
        trackContactAction: vi.fn(),
      }),
    { wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter> }
  );
  return result.current;
}

function renderCell(contact: Contact) {
  const columns = getColumns();
  const col: any = columns.find((c: any) => c.id === 'last_interaction');
  expect(col).toBeDefined();
  const cell = col.cell({ row: { original: contact } } as any);
  return render(<MemoryRouter>{cell}</MemoryRouter>);
}

describe('useContactTableColumns — Last interaction column (Story 55.5)', () => {
  it('exposes the column with DB order id "last_interaction"', () => {
    const columns = getColumns();
    const col: any = columns.find((c: any) => c.id === 'last_interaction');
    expect(col).toBeDefined();
    expect(col.header).toBe('Last interaction');
  });

  it('starts its sort toggle at DESC (most recent first) so the arrow matches the rows (DW-61)', () => {
    const columns = getColumns();
    const col: any = columns.find((c: any) => c.id === 'last_interaction');
    expect(col.sortDescFirst).toBe(true);
  });

  it('starts the Last verified sort toggle at ASC (stalest first) (DW-58)', () => {
    const columns = getColumns();
    const col: any = columns.find(
      (c: any) => c.id === 'verification_staleness'
    );
    expect(col).toBeDefined();
    expect(col.sortDescFirst).toBe(false);
  });

  it('labels an email interaction "Emailed <date>" with a matching aria-label', () => {
    const { getByTestId } = renderCell(
      baseContact({
        lastInteractionAt: '2026-06-01T00:00:00.000Z',
        lastInteractionType: 'email',
      })
    );
    const cell = getByTestId('virtualized-contact-table-interaction-c1');
    const date = new Date('2026-06-01T00:00:00.000Z').toLocaleDateString();
    expect(cell.textContent).toBe(`Emailed ${date}`);
    expect(cell.getAttribute('aria-label')).toBe(`Emailed ${date}`);
  });

  it('labels a meeting interaction "Met <date>"', () => {
    const { getByTestId } = renderCell(
      baseContact({
        lastInteractionAt: '2026-08-15T09:00:00.000Z',
        lastInteractionType: 'meeting',
      })
    );
    const cell = getByTestId('virtualized-contact-table-interaction-c1');
    const date = new Date('2026-08-15T09:00:00.000Z').toLocaleDateString();
    expect(cell.textContent).toBe(`Met ${date}`);
  });

  it('shows the "No interaction" empty display for never-interacted (NULL)', () => {
    const { getByTestId } = renderCell(
      baseContact({ lastInteractionAt: null, lastInteractionType: null })
    );
    const cell = getByTestId('virtualized-contact-table-interaction-c1');
    expect(cell.textContent).toBe('No interaction');
    expect(cell.getAttribute('aria-label')).toBe('No interaction');
  });
});
