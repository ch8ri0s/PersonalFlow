// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — the companies list feeds the visible ids to
 * `kg:sensitivity:getMany` and shows the AI-privacy lock beside the name of
 * the sensitive rows only (glue: VirtualizedCompaniesTable → columns →
 * NameCell).
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { VirtualizedCompaniesTable } from '../../../../src/renderer/src/components/CompaniesTable/VirtualizedCompaniesTable';

const mockGetMany = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true, data: [] })
);
vi.mock('../../../../src/renderer/src/ipc/clients', async (original) => {
  const actual = await original<Record<string, unknown>>();
  return { ...actual, sensitivityClient: { getMany: mockGetMany } };
});

const companies = [
  { id: 'co1', name: 'Acme Corporation', domain: 'acme.com' },
  { id: 'co2', name: 'Beta Industries', domain: 'beta.com' },
];

describe('VirtualizedCompaniesTable — AI-privacy lock (Story 72.1)', () => {
  it('shows the lock beside the name of sensitive companies only', async () => {
    mockGetMany.mockResolvedValue({ success: true, data: ['co1'] });

    render(
      <MemoryRouter>
        <VirtualizedCompaniesTable companies={companies as never} />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(
        within(
          screen.getByTestId('virtualized-companies-table-row-co1')
        ).getByTestId('sensitive-lock-indicator')
      ).toBeInTheDocument()
    );
    expect(mockGetMany).toHaveBeenCalledWith({ entityIds: ['co1', 'co2'] });
    expect(
      within(
        screen.getByTestId('virtualized-companies-table-row-co2')
      ).queryByTestId('sensitive-lock-indicator')
    ).toBeNull();
  });
});
