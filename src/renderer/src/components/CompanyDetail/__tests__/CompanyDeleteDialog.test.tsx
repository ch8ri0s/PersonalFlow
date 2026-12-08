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
import type { CompanyDeleteImpact } from '../useCompanyDeleteImpact';
import type { Company } from '../../../types/domain/company';

vi.mock('../AddNoteDialog', () => ({
  NoteEditorDialog: () => null,
}));

const { mockGetCascadeImpact } = vi.hoisted(() => ({
  mockGetCascadeImpact: vi.fn(),
}));
vi.mock('../../../ipc/clients', () => ({
  entityDirectClient: { getCascadeImpact: mockGetCascadeImpact },
}));

const ready = (relationCount: number): CompanyDeleteImpact => ({
  status: 'ready',
  relationCount,
});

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
      impact={ready(0)}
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
    renderDialog({ impact: ready(3) });

    const warning = screen.getByTestId('company-delete-linked-contacts');
    expect(warning).toHaveTextContent('3 links to contacts and other records');
    expect(warning).toHaveTextContent('records themselves are kept');
    expect(
      screen.queryByTestId('company-delete-no-linked-contacts')
    ).not.toBeInTheDocument();
  });

  it('uses the singular form for exactly one linked contact', () => {
    renderDialog({ impact: ready(1) });

    expect(
      screen.getByTestId('company-delete-linked-contacts')
    ).toHaveTextContent('1 link to a contact or other record');
  });

  it('shows no warning when no contact is linked', () => {
    renderDialog({ impact: ready(0) });

    expect(
      screen.queryByTestId('company-delete-linked-contacts')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('company-delete-no-linked-contacts')
    ).toBeInTheDocument();
  });

  it('while loading, shows a checking message and no verdict', () => {
    renderDialog({ impact: { status: 'loading' } });

    expect(
      screen.getByTestId('company-delete-impact-loading')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('company-delete-no-linked-contacts')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('company-delete-linked-contacts')
    ).not.toBeInTheDocument();
  });

  it('when the impact is unavailable, never claims nothing is affected', () => {
    renderDialog({ impact: { status: 'unavailable' } });

    expect(
      screen.getByTestId('company-delete-impact-unavailable')
    ).toHaveTextContent('Could not check what is linked');
    expect(
      screen.queryByTestId('company-delete-no-linked-contacts')
    ).not.toBeInTheDocument();
  });

  it('announces the impact politely (status), not as an urgent alert', () => {
    renderDialog({ impact: ready(2) });

    expect(screen.getByTestId('company-delete-impact')).toHaveAttribute(
      'role',
      'status'
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('bulk: titles with the count, lists every name and sums the impact', () => {
    renderDialog({
      companies: [
        { id: 'c1', name: 'Acme Corp' },
        { id: 'c2', name: 'Globex' },
        { id: 'c3', name: 'Initech' },
      ],
      impact: ready(5),
    });

    expect(screen.getByText('Delete 3 companies')).toBeInTheDocument();
    const names = screen.getByTestId('company-delete-names');
    expect(names).toHaveTextContent('Acme Corp');
    expect(names).toHaveTextContent('Globex');
    expect(names).toHaveTextContent('Initech');
    expect(
      screen.getByTestId('company-delete-linked-contacts')
    ).toHaveTextContent(
      '5 links to contacts and other records of the selected companies'
    );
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

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCascadeImpact.mockResolvedValue({
      success: true,
      data: { relationCount: 0, observationCount: 0 },
    });
  });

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

  it('shows the company name and the cascade impact of that company', async () => {
    mockGetCascadeImpact.mockResolvedValue({
      success: true,
      data: { relationCount: 2, observationCount: 0 },
    });
    renderDetail();
    expect(
      screen.getByText(/permanently delete Acme Corp/)
    ).toBeInTheDocument();
    expect(
      await screen.findByTestId('company-delete-linked-contacts')
    ).toHaveTextContent('2 links to contacts and other records');
    expect(mockGetCascadeImpact).toHaveBeenCalledWith({ id: 'c1' });
  });

  it('does not query the impact while the dialog is closed', () => {
    renderDetail({ deleteDialogOpen: false });
    expect(mockGetCascadeImpact).not.toHaveBeenCalled();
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
