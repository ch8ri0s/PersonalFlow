// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Companies table delete flow: per-row delete and bulk delete of the selected
 * rows, each behind a confirmation dialog that shows the linked-contacts
 * impact. The data table is stubbed to render the real select + actions cells.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { VirtualizedCompaniesTable } from '..';
import { RateLimitedError } from '../hooks/useCompaniesTableActions';
import type { Company as EntityCompany } from '../../../types';

const { toastSuccess, toastError, mockGetCascadeImpact } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  mockGetCascadeImpact: vi.fn(),
}));

// Backend cascade impact: relations removed by deleting each company. c4 has
// only FORMER employees (current contactCount 0) yet still loses 2 relations.
const relationCounts: Record<string, number> = { c1: 3, c2: 0, c3: 2, c4: 2 };

vi.mock('../../../ipc/clients', () => ({
  entityDirectClient: { getCascadeImpact: mockGetCascadeImpact },
}));

vi.mock('../../../hooks/app/useToast', () => ({
  useToast: () => ({ success: toastSuccess, error: toastError }),
}));

vi.mock('../../../hooks/domain/useSensitiveIds', () => ({
  useSensitiveIds: () => new Set<string>(),
}));
vi.mock('../hooks/useCompaniesTableAnalytics', () => ({
  useCompaniesTableAnalytics: vi.fn(),
}));
vi.mock('../../ContactsModal', () => ({ default: () => null }));
vi.mock('../../DuplicateManagement', () => ({
  ManualMergeDialog: () => null,
}));
vi.mock('../../../utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// Render the real `select` and `actions` column cells for each row.
vi.mock('../../../ui', async () => {
  const actual =
    await vi.importActual<typeof import('../../../ui')>('../../../ui');
  return {
    ...actual,
    VirtualizedDataTable: ({ data, columns }: any) => (
      <div>
        {data.map((company: any) => (
          <div key={company.id} data-testid={`row-${company.id}`}>
            {['select', 'actions'].map((id) => {
              const column = columns.find((c: any) => c.id === id);
              return (
                <React.Fragment key={id}>
                  {column.cell({ row: { original: company } })}
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </div>
    ),
  };
});

const companies = [
  { id: 'c1', name: 'Acme Corp', contactCount: 3 },
  { id: 'c2', name: 'Globex', contactCount: 0 },
  { id: 'c3', name: 'Initech', contactCount: 2 },
] as EntityCompany[];

const page2 = [
  { id: 'c4', name: 'Hooli', contactCount: 0 },
  { id: 'c5', name: 'Umbrella', contactCount: 1 },
] as EntityCompany[];

const setup = (
  props: Partial<React.ComponentProps<typeof VirtualizedCompaniesTable>> = {}
) => {
  const onDeleteCompany = vi.fn().mockResolvedValue(undefined);
  const onDeleted = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <VirtualizedCompaniesTable
        companies={companies}
        onDeleteCompany={onDeleteCompany}
        onDeleted={onDeleted}
        {...props}
      />
    </MemoryRouter>
  );
  return { user, onDeleteCompany, onDeleted };
};

const openRowDelete = async (
  user: ReturnType<typeof userEvent.setup>,
  id: string
) => {
  await user.click(
    screen.getByTestId(`virtualized-companies-table-actions-${id}`)
  );
  await user.click(
    await screen.findByTestId(`virtualized-companies-table-delete-${id}`)
  );
};

const select = (user: ReturnType<typeof userEvent.setup>, ids: string[]) =>
  Promise.all(
    ids.map((id) =>
      user.click(screen.getByTestId(`virtualized-companies-table-select-${id}`))
    )
  );

describe('VirtualizedCompaniesTable — delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCascadeImpact.mockImplementation(async ({ id }: { id: string }) => ({
      success: true,
      data: { relationCount: relationCounts[id] ?? 0, observationCount: 0 },
    }));
  });

  describe('row delete', () => {
    it('asks for confirmation first and deletes nothing yet', async () => {
      const { user, onDeleteCompany } = setup();

      await openRowDelete(user, 'c1');

      expect(screen.getByTestId('company-delete-dialog')).toBeInTheDocument();
      expect(
        screen.getByText(/permanently delete Acme Corp/)
      ).toBeInTheDocument();
      expect(onDeleteCompany).not.toHaveBeenCalled();
    });

    it('cancel deletes nothing and does not refresh', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      await openRowDelete(user, 'c1');

      await user.click(screen.getByTestId('company-delete-cancel'));

      await waitFor(() =>
        expect(
          screen.queryByTestId('company-delete-dialog')
        ).not.toBeInTheDocument()
      );
      expect(onDeleteCompany).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(toastSuccess).not.toHaveBeenCalled();
    });

    it('confirm deletes that company, refreshes the list and closes', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      await openRowDelete(user, 'c1');

      await user.click(screen.getByTestId('company-delete-confirm'));

      await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
      expect(onDeleteCompany).toHaveBeenCalledTimes(1);
      expect(onDeleteCompany).toHaveBeenCalledWith('c1');
      expect(toastSuccess).toHaveBeenCalledWith('1 company deleted');
      await waitFor(() =>
        expect(
          screen.queryByTestId('company-delete-dialog')
        ).not.toBeInTheDocument()
      );
    });

    it('warns about what deleting that company removes (backend cascade count)', async () => {
      const { user } = setup();
      await openRowDelete(user, 'c1');

      expect(
        await screen.findByTestId('company-delete-linked-contacts')
      ).toHaveTextContent('3 links to contacts and other records');
      expect(mockGetCascadeImpact).toHaveBeenCalledWith({ id: 'c1' });
    });

    it('shows no warning for a company with nothing linked', async () => {
      const { user } = setup();
      await openRowDelete(user, 'c2');

      expect(
        await screen.findByTestId('company-delete-no-linked-contacts')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('company-delete-linked-contacts')
      ).not.toBeInTheDocument();
    });

    it('warns for a company with only FORMER employees (current contact count is 0)', async () => {
      // Regression: the table count (current employees only) read 0 while the
      // delete still removes the former employees' relations.
      const { user } = setup({ companies: [...companies, ...page2] });
      await openRowDelete(user, 'c4');

      expect(
        await screen.findByTestId('company-delete-linked-contacts')
      ).toHaveTextContent('2 links to contacts and other records');
      expect(
        screen.queryByTestId('company-delete-no-linked-contacts')
      ).not.toBeInTheDocument();
    });

    it('never claims nothing is affected when the impact cannot be checked', async () => {
      mockGetCascadeImpact.mockResolvedValue({ success: false, error: 'x' });
      const { user } = setup();
      await openRowDelete(user, 'c2');

      expect(
        await screen.findByTestId('company-delete-impact-unavailable')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('company-delete-no-linked-contacts')
      ).not.toBeInTheDocument();
    });

    it('on failure toasts, keeps the dialog open and does not refresh', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      onDeleteCompany.mockRejectedValueOnce(new Error('boom'));
      await openRowDelete(user, 'c1');

      await user.click(screen.getByTestId('company-delete-confirm'));

      await waitFor(() =>
        expect(toastError).toHaveBeenCalledWith('Failed to delete company')
      );
      expect(screen.getByTestId('company-delete-dialog')).toBeInTheDocument();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(toastSuccess).not.toHaveBeenCalled();
    });

    it('can retry after a failure', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      onDeleteCompany.mockRejectedValueOnce(new Error('boom'));
      await openRowDelete(user, 'c1');
      await user.click(screen.getByTestId('company-delete-confirm'));
      await waitFor(() => expect(toastError).toHaveBeenCalled());

      await user.click(screen.getByTestId('company-delete-confirm'));

      await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
      expect(onDeleteCompany).toHaveBeenCalledTimes(2);
    });

    it('does not offer delete when no onDeleteCompany is given', async () => {
      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <VirtualizedCompaniesTable companies={companies} />
        </MemoryRouter>
      );

      await user.click(
        screen.getByTestId('virtualized-companies-table-actions-c1')
      );
      await screen.findByTestId('virtualized-companies-table-view-c1');
      expect(
        screen.queryByTestId('virtualized-companies-table-delete-c1')
      ).not.toBeInTheDocument();
    });
  });

  describe('bulk delete', () => {
    it('shows "Delete Selected" only once rows are selected', async () => {
      const { user } = setup();
      expect(
        screen.queryByTestId(
          'virtualized-companies-table-delete-selected-button'
        )
      ).not.toBeInTheDocument();

      await select(user, ['c1']);

      expect(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      ).toBeInTheDocument();
    });

    it('lists the selected companies in selection order and sums the cascade impact', async () => {
      const { user } = setup();
      await select(user, ['c1', 'c3']);

      await user.click(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      );

      const dialog = screen.getByTestId('company-delete-dialog');
      expect(
        within(dialog).getByText('Delete 2 companies')
      ).toBeInTheDocument();
      const names = within(dialog).getByTestId('company-delete-names');
      expect(
        within(names)
          .getAllByRole('listitem')
          .map((li) => li.textContent)
      ).toEqual(['Acme Corp', 'Initech']);
      expect(
        await within(dialog).findByTestId('company-delete-linked-contacts')
      ).toHaveTextContent(
        '5 links to contacts and other records of the selected companies'
      );
    });

    it('cancel deletes nothing and keeps the selection', async () => {
      const { user, onDeleteCompany } = setup();
      await select(user, ['c1', 'c3']);
      await user.click(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      );

      await user.click(screen.getByTestId('company-delete-cancel'));

      await waitFor(() =>
        expect(
          screen.queryByTestId('company-delete-dialog')
        ).not.toBeInTheDocument()
      );
      expect(onDeleteCompany).not.toHaveBeenCalled();
      expect(
        screen.getByTestId('virtualized-companies-table-selected-count')
      ).toHaveTextContent('2');
    });

    it('confirm deletes every selected company, clears selection and refreshes once', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      await select(user, ['c1', 'c3']);
      await user.click(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      );

      await user.click(screen.getByTestId('company-delete-confirm'));

      await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
      expect(onDeleteCompany.mock.calls.map((c) => c[0]).sort()).toEqual([
        'c1',
        'c3',
      ]);
      expect(toastSuccess).toHaveBeenCalledWith('2 companies deleted');
      expect(
        screen.queryByTestId('virtualized-companies-table-selected-actions')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('company-delete-dialog')
      ).not.toBeInTheDocument();
    });

    it('partial failure toasts the counts, still refreshes and keeps only the failed rows selected', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      onDeleteCompany.mockImplementation(async (id: string) => {
        if (id === 'c3') throw new Error('boom');
      });
      await select(user, ['c1', 'c3']);
      await user.click(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      );

      await user.click(screen.getByTestId('company-delete-confirm'));

      await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
      expect(onDeleted).toHaveBeenCalledWith(1);
      expect(onDeleteCompany).toHaveBeenCalledTimes(2);
      expect(toastError).toHaveBeenCalledWith(
        '1 deleted. 1 company could not be deleted and stays selected.'
      );
      expect(toastSuccess).not.toHaveBeenCalled();
      // Only the failed row (c3) is still selected, ready for a retry.
      expect(
        screen.getByTestId('virtualized-companies-table-selected-count')
      ).toHaveTextContent('1');
      expect(
        screen.getByTestId('virtualized-companies-table-select-c3')
      ).toBeChecked();
      expect(
        screen.getByTestId('virtualized-companies-table-select-c1')
      ).not.toBeChecked();
    });

    it('waits out the rate limiter instead of failing rows (kg:entity:delete is 50/min)', async () => {
      const { user, onDeleteCompany, onDeleted } = setup();
      let limited = true;
      onDeleteCompany.mockImplementation(async (id: string) => {
        if (id === 'c3' && limited) {
          limited = false;
          throw new RateLimitedError('Rate limit exceeded', 1);
        }
      });
      await select(user, ['c1', 'c3']);
      await user.click(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      );

      await user.click(screen.getByTestId('company-delete-confirm'));

      await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(2), {
        timeout: 4000,
      });
      expect(onDeleteCompany).toHaveBeenCalledTimes(3); // c1, c3 (limited), c3
      expect(toastSuccess).toHaveBeenCalledWith('2 companies deleted');
      expect(toastError).not.toHaveBeenCalled();
    });

    it('names a selection that spans pages, including rows no longer on screen', async () => {
      const user = userEvent.setup();
      const onDeleteCompany = vi.fn().mockResolvedValue(undefined);
      const view = (list: EntityCompany[]) => (
        <MemoryRouter>
          <VirtualizedCompaniesTable
            companies={list}
            onDeleteCompany={onDeleteCompany}
          />
        </MemoryRouter>
      );
      const { rerender } = render(view(companies));
      await select(user, ['c1']);

      rerender(view(page2)); // next server page: c1 is no longer in `companies`
      await select(user, ['c4']);
      await user.click(
        screen.getByTestId('virtualized-companies-table-delete-selected-button')
      );

      const names = within(screen.getByTestId('company-delete-names'));
      expect(
        names.getAllByRole('listitem').map((li) => li.textContent)
      ).toEqual(['Acme Corp', 'Hooli']);
      await user.click(screen.getByTestId('company-delete-confirm'));
      await waitFor(() =>
        expect(onDeleteCompany.mock.calls.map((c) => c[0])).toEqual([
          'c1',
          'c4',
        ])
      );
    });

    it('is not offered when no onDeleteCompany is given', async () => {
      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <VirtualizedCompaniesTable companies={companies} />
        </MemoryRouter>
      );
      await user.click(
        screen.getByTestId('virtualized-companies-table-select-c1')
      );

      expect(
        screen.queryByTestId(
          'virtualized-companies-table-delete-selected-button'
        )
      ).not.toBeInTheDocument();
    });
  });
});
