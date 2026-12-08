// @vitest-environment happy-dom
/**
 * LinkCompanyDialog — link a contact to an existing or new company (was 0%).
 * Mocks only the IPC clients, the search util and the toast.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  search: vi.fn(),
  create: vi.fn(),
  changeCompany: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../../src/renderer/src/utils/companyAutocomplete', () => ({
  searchCompanies: h.search,
}));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: { create: h.create },
  contactClient: { changeCompany: h.changeCompany },
}));
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => h.toast,
}));

import { LinkCompanyDialog } from '../../../../src/renderer/src/components/ContactDetail/LinkCompanyDialog';

const t = (key: string, options?: Record<string, unknown>) =>
  options?.query ? `${key}:${String(options.query)}` : key;

const acme = { id: 'co-1', name: 'Acme Corp', domain: 'acme.com' };

function setup() {
  const onOpenChange = vi.fn();
  const onLinked = vi.fn().mockResolvedValue(undefined);
  render(
    <LinkCompanyDialog
      open
      onOpenChange={onOpenChange}
      contactId="c-1"
      onLinked={onLinked}
      t={t}
    />
  );
  return { onOpenChange, onLinked, user: userEvent.setup() };
}

const input = () => screen.getByTestId('link-company-search-input');

describe('LinkCompanyDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.search.mockResolvedValue({ companies: [acme] });
    h.changeCompany.mockResolvedValue({ success: true });
    h.create.mockResolvedValue({ success: true, data: { id: 'co-new' } });
  });

  it('shows the hint and does not search for fewer than 2 characters', async () => {
    const { user } = setup();
    expect(
      screen.getByText('contacts.linkToCompanyDescription', { selector: 'div' })
    ).toBeVisible();
    await user.type(input(), 'A');
    expect(h.search).not.toHaveBeenCalled();
  });

  it('lists matches plus a "create new" option when there is no exact match', async () => {
    const { user } = setup();
    await user.type(input(), 'Acm');

    expect(await screen.findByText('Acme Corp')).toBeVisible();
    expect(screen.getByText('acme.com')).toBeVisible();
    expect(h.search).toHaveBeenCalledWith('Acm', 8);
    // second row is the create option, labelled with the typed text
    expect(screen.getByTestId('link-company-option-1')).toHaveTextContent(
      'Acm'
    );
    expect(screen.getByText('common.create')).toBeVisible();
  });

  it('omits the "create new" option on an exact (case-insensitive) match', async () => {
    const { user } = setup();
    await user.type(input(), 'acme corp');

    await screen.findByText('Acme Corp');
    expect(
      screen.queryByTestId('link-company-option-1')
    ).not.toBeInTheDocument();
  });

  it('with no search hits it still offers to create the typed company (the no-results message is unreachable)', async () => {
    h.search.mockResolvedValue({ companies: [] });
    const { user } = setup();
    await user.type(input(), 'zz');
    // an empty search still offers "create", so the row list has one entry
    expect(
      await screen.findByTestId('link-company-option-0')
    ).toHaveTextContent('zz');
  });

  it('selecting an existing company links by id, toasts, closes and refreshes', async () => {
    const { user, onOpenChange, onLinked } = setup();
    await user.type(input(), 'Acm');
    await user.click(await screen.findByTestId('link-company-option-0'));

    await waitFor(() => expect(onLinked).toHaveBeenCalledTimes(1));
    expect(h.create).not.toHaveBeenCalled();
    expect(h.changeCompany).toHaveBeenCalledWith({
      contactId: 'c-1',
      companyId: 'co-1',
    });
    expect(h.toast.success).toHaveBeenCalledWith(
      'contacts.companyLinkedSuccess'
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('selecting "create new" creates the Company first, then links to the new id', async () => {
    const { user, onLinked } = setup();
    await user.type(input(), 'Acm');
    await user.click(await screen.findByTestId('link-company-option-1'));

    await waitFor(() => expect(onLinked).toHaveBeenCalled());
    expect(h.create).toHaveBeenCalledWith({
      type: 'Company',
      data: { name: 'Acm' },
    });
    expect(h.changeCompany).toHaveBeenCalledWith({
      contactId: 'c-1',
      companyId: 'co-new',
    });
  });

  it('Enter selects the highlighted row; ArrowDown moves the highlight', async () => {
    const { user, onLinked } = setup();
    await user.type(input(), 'Acm');
    await screen.findByTestId('link-company-option-1');
    await user.keyboard('{ArrowDown}{Enter}');

    await waitFor(() => expect(onLinked).toHaveBeenCalled());
    expect(h.create).toHaveBeenCalled(); // row 1 is the create option
  });

  it('a failed company creation toasts the failure and never links', async () => {
    h.create.mockResolvedValue({ success: false, error: 'boom' });
    const { user, onLinked, onOpenChange } = setup();
    await user.type(input(), 'Acm');
    await user.click(await screen.findByTestId('link-company-option-1'));

    await waitFor(() =>
      expect(h.toast.error).toHaveBeenCalledWith('contacts.companyLinkFailed')
    );
    expect(h.changeCompany).not.toHaveBeenCalled();
    expect(onLinked).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it('a failed link toasts the failure, stays open, and re-enables the input', async () => {
    h.changeCompany.mockResolvedValue({ success: false, error: 'nope' });
    const { user, onLinked, onOpenChange } = setup();
    await user.type(input(), 'Acm');
    await user.click(await screen.findByTestId('link-company-option-0'));

    await waitFor(() =>
      expect(h.toast.error).toHaveBeenCalledWith('contacts.companyLinkFailed')
    );
    expect(onLinked).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    await waitFor(() => expect(input()).toBeEnabled());
  });

  it('a thrown IPC error is handled the same way', async () => {
    h.changeCompany.mockRejectedValue(new Error('ipc down'));
    const { user } = setup();
    await user.type(input(), 'Acm');
    await user.click(await screen.findByTestId('link-company-option-0'));

    await waitFor(() =>
      expect(h.toast.error).toHaveBeenCalledWith('contacts.companyLinkFailed')
    );
  });

  it('Escape closes without linking', async () => {
    const { user, onOpenChange } = setup();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(h.changeCompany).not.toHaveBeenCalled();
  });
});
