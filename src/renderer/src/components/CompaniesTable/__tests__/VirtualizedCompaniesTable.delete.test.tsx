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
import type { Company as EntityCompany } from '../../../types';

const { toastSuccess, toastError } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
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
  beforeEach(() => vi.clearAllMocks());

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

    it('warns about the linked contacts of that company', async () => {
      const { user } = setup();
      await openRowDelete(user, 'c1');

      expect(
        screen.getByTestId('company-delete-linked-contacts')
      ).toHaveTextContent('3 contacts are linked');
    });

    it('shows no warning for a company without contacts', async () => {
      const { user } = setup();
      await openRowDelete(user, 'c2');

      expect(
        screen.queryByTestId('company-delete-linked-contacts')
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('company-delete-no-linked-contacts')
      ).toBeInTheDocument();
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

    it('lists the selected companies and sums their linked contacts', async () => {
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
      expect(names).toHaveTextContent('Acme Corp');
      expect(names).toHaveTextContent('Initech');
      expect(names).not.toHaveTextContent('Globex');
      expect(
        within(dialog).getByTestId('company-delete-linked-contacts')
      ).toHaveTextContent('5 contacts are linked to the selected companies');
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

    it('partial failure toasts the error, still refreshes and clears the selection', async () => {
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
      expect(onDeleteCompany).toHaveBeenCalledTimes(2);
      expect(toastError).toHaveBeenCalledWith(
        'Some companies could not be deleted'
      );
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('virtualized-companies-table-selected-actions')
      ).not.toBeInTheDocument();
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
