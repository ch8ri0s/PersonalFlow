// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * An open row menu must survive background updates of the companies table.
 * Runs against the REAL VirtualizedDataTable: the other suites stub it, which
 * hides how cells are mounted.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { VirtualizedCompaniesTable } from '..';
import type { Company as EntityCompany } from '../../../types';

const { mockGetMany } = vi.hoisted(() => ({ mockGetMany: vi.fn() }));

vi.mock('../../../ipc/clients', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../ipc/clients')>()),
  sensitivityClient: { getMany: mockGetMany },
  entityDirectClient: {
    getCascadeImpact: vi.fn().mockResolvedValue({
      success: true,
      data: { relationCount: 0, observationCount: 0 },
    }),
  },
}));
vi.mock('../hooks/useCompaniesTableAnalytics', () => ({
  useCompaniesTableAnalytics: vi.fn(),
}));
vi.mock('../../ContactsModal', () => ({ default: () => null }));
vi.mock('../../DuplicateManagement', () => ({ ManualMergeDialog: () => null }));

const acme = { id: 'c1', name: 'Acme Corp', contactCount: 3 };
const globex = { id: 'c2', name: 'Globex', contactCount: 0 };

const table = (companies: object[]) => (
  <MemoryRouter>
    <VirtualizedCompaniesTable
      companies={companies as EntityCompany[]}
      onDeleteCompany={vi.fn()}
    />
  </MemoryRouter>
);

const actionsId = (id: string) => `virtualized-companies-table-actions-${id}`;
const deleteId = (id: string) => `virtualized-companies-table-delete-${id}`;

describe('VirtualizedCompaniesTable — open row menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMany.mockResolvedValue({ success: true, data: [] });
  });

  it('stays open when the sensitivity lookup of the list answers', async () => {
    let answer: (reply: unknown) => void = () => undefined;
    mockGetMany.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    const user = userEvent.setup();
    render(table([acme]));
    await user.click(screen.getByTestId(actionsId('c1')));
    const item = await screen.findByTestId(deleteId('c1'));

    await act(async () => answer({ success: true, data: ['c1'] }));

    // Same DOM node, still attached: not closed, not remounted.
    expect(item).toBeInTheDocument();
    await user.click(item);
    expect(screen.getByTestId('company-delete-dialog')).toHaveTextContent(
      'Acme Corp'
    );
  });

  it('keeps pointing at the same company when a refresh shifts the rows', async () => {
    const user = userEvent.setup();
    const { rerender } = render(table([globex]));
    await user.click(screen.getByTestId(actionsId('c2')));
    const item = await screen.findByTestId(deleteId('c2'));

    // Acme is added above Globex while the menu is open.
    await act(async () => rerender(table([acme, globex])));

    expect(screen.queryByTestId(deleteId('c1'))).not.toBeInTheDocument();
    expect(item).toBeInTheDocument();
    await user.click(item);
    expect(screen.getByTestId('company-delete-dialog')).toHaveTextContent(
      'Globex'
    );
  });

  it('keeps keyboard focus on a row checkbox after toggling it', async () => {
    const user = userEvent.setup();
    render(table([acme, globex]));
    const checkbox = screen.getByTestId(
      'virtualized-companies-table-select-c1'
    );

    await user.click(checkbox);

    expect(checkbox).toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveFocus();
  });
});
