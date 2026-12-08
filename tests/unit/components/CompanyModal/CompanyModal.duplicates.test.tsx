// @vitest-environment happy-dom
/**
 * CompanyModal duplicate-warning flow through the real DuplicateWarning:
 * blur → warning → (use existing | create anyway) → submit gating.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CompanyModal } from '../../../../src/renderer/src/components/CompanyModal/CompanyModal';

const h = vi.hoisted(() => ({
  search: vi.fn(),
  create: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

vi.mock('../../../../src/renderer/src/services/domain/CompanyService', () => ({
  CompanyService: { search: h.search, create: h.create },
}));
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => h.toast,
}));
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tCompanies: (key: string) =>
      ({
        createCompany: 'New Company',
        companyName: 'Company Name',
        duplicateWarning: 'A company with this name already exists',
        useExisting: 'Use Existing',
        createAnyway: 'Create Anyway',
        usingExisting: 'Using existing company',
      })[key] ?? key,
    tCommon: (key: string) => key,
  }),
}));

const acme = { id: 'co-1', name: 'Acme', domain: 'acme.com' };

function setup() {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  render(
    <CompanyModal open onOpenChange={onOpenChange} onSuccess={onSuccess} />
  );
  return { onOpenChange, onSuccess, user: userEvent.setup() };
}

async function typeNameAndBlur(user: ReturnType<typeof userEvent.setup>) {
  const name = screen.getByLabelText(/company name/i);
  await user.type(name, 'Acme');
  await user.tab();
}

describe('CompanyModal duplicate warning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.search.mockResolvedValue({ success: true, data: { companies: [acme] } });
    h.create.mockResolvedValue({ success: true, data: { id: 'co-new' } });
  });

  it('shows the warning with the matching company after blurring the name', async () => {
    const { user } = setup();
    await typeNameAndBlur(user);

    expect(await screen.findByTestId('duplicate-warning')).toBeVisible();
    expect(h.search).toHaveBeenCalledWith('Acme', 5);
    expect(screen.getByTestId('exact-match-item')).toHaveTextContent('Acme');
  });

  it('does not search for a name shorter than 2 characters', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/company name/i), 'A');
    await user.tab();
    expect(h.search).not.toHaveBeenCalled();
    expect(screen.queryByTestId('duplicate-warning')).not.toBeInTheDocument();
  });

  it('blocks submit while the warning is unacknowledged', async () => {
    const { user, onSuccess } = setup();
    await typeNameAndBlur(user);
    await screen.findByTestId('duplicate-warning');

    await user.click(screen.getByTestId('company-modal-submit'));
    expect(h.create).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('"use existing" reports the existing company, creates nothing and closes', async () => {
    const { user, onSuccess, onOpenChange } = setup();
    await typeNameAndBlur(user);
    await user.click(await screen.findByTestId('use-existing-button'));

    expect(h.create).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'co-1', type: 'Company', name: 'Acme' })
    );
    expect(h.toast.info).toHaveBeenCalledWith('Using existing company');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('"create anyway" unblocks the submit, which then creates the company', async () => {
    const { user, onSuccess } = setup();
    await typeNameAndBlur(user);
    await user.click(await screen.findByTestId('create-anyway-button'));
    await user.click(screen.getByTestId('company-modal-submit'));

    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0][0]).toMatchObject({ name: 'Acme' });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it('editing the name after acknowledging re-arms the block', async () => {
    const { user } = setup();
    await typeNameAndBlur(user);
    await user.click(await screen.findByTestId('create-anyway-button'));
    await user.type(screen.getByLabelText(/company name/i), 'X');
    await user.click(screen.getByTestId('company-modal-submit'));

    expect(h.create).not.toHaveBeenCalled();
  });

  it('a failed duplicate lookup shows no warning and does not block creating', async () => {
    h.search.mockResolvedValue({ success: false, error: 'down' });
    const { user } = setup();
    await typeNameAndBlur(user);
    await waitFor(() => expect(h.search).toHaveBeenCalled());
    expect(screen.queryByTestId('duplicate-warning')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('company-modal-submit'));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
  });
});
