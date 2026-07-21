/**
 * CoworkersCard tests — "select a contact, quickly see coworkers at their
 * company" affordance. Backed by the Story 56.2 `contactsAtCompany`
 * point-in-time query (called with today's date). Mocks the typed IPC client
 * (the unit boundary), matching EmploymentAsOfLookup.test.tsx's pattern.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  relationDirectClient: { contactsAtCompany: vi.fn() },
}));

import { CoworkersCard } from '../../../../src/renderer/src/components/Employment/CoworkersCard';
import { relationDirectClient } from '../../../../src/renderer/src/ipc/clients';

const contactsAtCompany = relationDirectClient.contactsAtCompany as ReturnType<
  typeof vi.fn
>;

const mockT = (key: string, options?: Record<string, unknown>): string => {
  const m: Record<string, string> = {
    'contacts.coworkers': 'Coworkers',
    'contacts.coworkersAt': `Coworkers at ${options?.company}`,
    'contacts.coworkersLoading': 'Loading coworkers…',
    'contacts.noCoworkers': 'No other contacts recorded at this company yet',
    'contacts.unnamedContact': 'Unnamed Contact',
  };
  return m[key] ?? key;
};

beforeEach(() => {
  contactsAtCompany.mockReset();
});

function renderCard(): ReturnType<typeof render> {
  return render(
    <MemoryRouter>
      <CoworkersCard
        contactId="c1"
        companyId="acme"
        companyName="Acme"
        t={mockT}
      />
    </MemoryRouter>
  );
}

describe('CoworkersCard', () => {
  it('queries contactsAtCompany for the company, excluding the contact itself, with a YYYY-MM-DD date', async () => {
    contactsAtCompany.mockResolvedValue({ success: true, data: [] });

    renderCard();

    await waitFor(() => expect(contactsAtCompany).toHaveBeenCalled());
    expect(contactsAtCompany).toHaveBeenCalledWith({
      companyId: 'acme',
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it('lists coworkers, excluding the contact itself', async () => {
    contactsAtCompany.mockResolvedValue({
      success: true,
      data: [
        {
          relationId: 'r1',
          contactId: 'c1',
          contactName: 'Self',
          jobTitle: 'Self Role',
          startDate: null,
          endDate: null,
        },
        {
          relationId: 'r2',
          contactId: 'c2',
          contactName: 'Jane Smith',
          jobTitle: 'Engineer',
          startDate: null,
          endDate: null,
        },
      ],
    });

    renderCard();

    await waitFor(() => expect(screen.getByText('Jane Smith')).toBeTruthy());
    expect(screen.getByText('Engineer')).toBeTruthy();
    expect(screen.queryByText('Self')).toBeNull();
  });

  it('shows the empty state when no other contacts are recorded at the company', async () => {
    contactsAtCompany.mockResolvedValue({ success: true, data: [] });

    renderCard();

    await waitFor(() =>
      expect(
        screen.getByText('No other contacts recorded at this company yet')
      ).toBeTruthy()
    );
  });

  it('surfaces a backend error', async () => {
    contactsAtCompany.mockResolvedValue({ success: false, error: 'boom' });

    renderCard();

    await waitFor(() => expect(screen.getByText('boom')).toBeTruthy());
  });

  it('renders the company name in the heading', async () => {
    contactsAtCompany.mockResolvedValue({ success: true, data: [] });

    renderCard();

    expect(await screen.findByText('Coworkers at Acme')).toBeTruthy();
  });
});
