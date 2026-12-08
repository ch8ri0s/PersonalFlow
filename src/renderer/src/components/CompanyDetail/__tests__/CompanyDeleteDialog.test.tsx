// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * CompanyDeleteDialog + CompanyDetailDialogs (delete half): confirm / cancel
 * paths, the linked-contacts impact warning, and the in-flight guard.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CompanyDeleteDialog } from '../CompanyDeleteDialog';
import { CompanyDetailDialogs } from '../CompanyDetailDialogs';
import type { Company } from '../../../types/domain/company';

vi.mock('../AddNoteDialog', () => ({
  NoteEditorDialog: () => null,
}));

const renderDialog = (
  props: Partial<React.ComponentProps<typeof CompanyDeleteDialog>> = {}
) => {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <CompanyDeleteDialog
      open
      onOpenChange={onOpenChange}
      companies={[{ id: 'c1', name: 'Acme Corp' }]}
      linkedContactCount={0}
      onConfirm={onConfirm}
      {...props}
    />
  );
  return { onConfirm, onOpenChange };
};

describe('CompanyDeleteDialog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('names the company and does nothing until confirmed', () => {
    const { onConfirm } = renderDialog();

    expect(screen.getByTestId('company-delete-dialog')).toBeInTheDocument();
    expect(
      screen.getByText(/permanently delete Acme Corp/)
    ).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancel closes without confirming', async () => {
    const user = userEvent.setup();
    const { onConfirm, onOpenChange } = renderDialog();

    await user.click(screen.getByTestId('company-delete-cancel'));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('Escape closes without confirming', async () => {
    const user = userEvent.setup();
    const { onConfirm, onOpenChange } = renderDialog();

    await user.keyboard('{Escape}');

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('confirm calls onConfirm once and leaves closing to the caller', async () => {
    const user = userEvent.setup();
    const { onConfirm, onOpenChange } = renderDialog();

    await user.click(screen.getByTestId('company-delete-confirm'));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    // preventDefault keeps the dialog open until the delete settles.
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('warns about linked contacts when there are some', () => {
    renderDialog({ linkedContactCount: 3 });

    const warning = screen.getByTestId('company-delete-linked-contacts');
    expect(warning).toHaveTextContent('3 contacts are linked');
    expect(warning).toHaveTextContent('contacts are kept');
    expect(
      screen.queryByTestId('company-delete-no-linked-contacts')
    ).not.toBeInTheDocument();
  });

  it('uses the singular form for exactly one linked contact', () => {
    renderDialog({ linkedContactCount: 1 });

    expect(
      screen.getByTestId('company-delete-linked-contacts')
    ).toHaveTextContent('1 contact is linked');
  });

  it('shows no warning when no contact is linked', () => {
    renderDialog({ linkedContactCount: 0 });

    expect(
      screen.queryByTestId('company-delete-linked-contacts')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('company-delete-no-linked-contacts')
    ).toBeInTheDocument();
  });

  it('bulk: titles with the count, lists every name and sums the impact', () => {
    renderDialog({
      companies: [
        { id: 'c1', name: 'Acme Corp' },
        { id: 'c2', name: 'Globex' },
        { id: 'c3', name: 'Initech' },
      ],
      linkedContactCount: 5,
    });

    expect(screen.getByText('Delete 3 companies')).toBeInTheDocument();
    const names = screen.getByTestId('company-delete-names');
    expect(names).toHaveTextContent('Acme Corp');
    expect(names).toHaveTextContent('Globex');
    expect(names).toHaveTextContent('Initech');
    expect(
      screen.getByTestId('company-delete-linked-contacts')
    ).toHaveTextContent('5 contacts are linked to the selected companies');
  });

  it('while deleting, disables both buttons and ignores another confirm', async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderDialog({ isDeleting: true });

    expect(screen.getByTestId('company-delete-cancel')).toBeDisabled();
    const confirm = screen.getByTestId('company-delete-confirm');
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('CompanyDetailDialogs delete dialog', () => {
  const company = { id: 'c1', name: 'Acme Corp' } as Company;

  const renderDetail = (
    overrides: Partial<React.ComponentProps<typeof CompanyDetailDialogs>> = {}
  ) => {
    const onDeleteConfirm = vi.fn();
    const setDeleteDialogOpen = vi.fn();
    render(
      <CompanyDetailDialogs
        company={company}
        isNoteDialogOpen={false}
        setIsNoteDialogOpen={vi.fn()}
        editingNote={null}
        onNoteRefresh={vi.fn()}
        deleteDialogOpen
        setDeleteDialogOpen={setDeleteDialogOpen}
        onDeleteConfirm={onDeleteConfirm}
        linkedContactCount={2}
        {...overrides}
      />
    );
    return { onDeleteConfirm, setDeleteDialogOpen };
  };

  it('is hidden while deleteDialogOpen is false', () => {
    renderDetail({ deleteDialogOpen: false });
    expect(
      screen.queryByTestId('company-delete-dialog')
    ).not.toBeInTheDocument();
  });

  it('shows the company name and the linked-contacts warning', () => {
    renderDetail();
    expect(
      screen.getByText(/permanently delete Acme Corp/)
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('company-delete-linked-contacts')
    ).toHaveTextContent('2 contacts are linked');
  });

  it('cancel does not call onDeleteConfirm', async () => {
    const user = userEvent.setup();
    const { onDeleteConfirm } = renderDetail();

    await user.click(screen.getByTestId('company-delete-cancel'));

    expect(onDeleteConfirm).not.toHaveBeenCalled();
  });

  it('confirm calls onDeleteConfirm exactly once', async () => {
    const user = userEvent.setup();
    const { onDeleteConfirm } = renderDetail();

    await user.click(screen.getByTestId('company-delete-confirm'));

    expect(onDeleteConfirm).toHaveBeenCalledTimes(1);
  });
});
