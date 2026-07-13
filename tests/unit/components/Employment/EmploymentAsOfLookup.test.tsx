/**
 * EmploymentAsOfLookup tests — Story 56.2 (AC5).
 * The minimal point-in-time employment affordance: a date input that drives
 * `relationDirectClient.employerAsOf` and renders the result, proving the query
 * round-trips to the renderer. Mocks the typed IPC client (the unit boundary).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  relationDirectClient: { employerAsOf: vi.fn() },
}));

import { EmploymentAsOfLookup } from '../../../../src/renderer/src/components/Employment/EmploymentAsOfLookup';
import { relationDirectClient } from '../../../../src/renderer/src/ipc/clients';

const employerAsOf = relationDirectClient.employerAsOf as ReturnType<
  typeof vi.fn
>;

const mockT = (key: string): string => {
  const m: Record<string, string> = {
    'contacts.asOfDateLabel': 'Employer as of date',
    'contacts.asOfLoading': 'Looking up…',
    'contacts.asOfNoEmployer': 'No employer on this date',
  };
  return m[key] ?? key;
};

beforeEach(() => {
  employerAsOf.mockReset();
});

function setDate(value: string): void {
  fireEvent.change(screen.getByTestId('employment-asof-input'), {
    target: { value },
  });
}

describe('EmploymentAsOfLookup (Story 56.2 AC5)', () => {
  it('renders an accessible, labelled date input', () => {
    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    expect(screen.getByLabelText('Employer as of date')).toBeTruthy();
  });

  it('looks up and displays the employer active on the chosen date', async () => {
    employerAsOf.mockResolvedValue({
      success: true,
      data: [
        {
          relationId: 'r1',
          companyId: 'acme',
          companyName: 'Acme',
          jobTitle: 'Engineer',
          startDate: '2020-01-01',
          endDate: null,
          isCurrent: true,
        },
      ],
    });

    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('2021-06-01');

    expect(employerAsOf).toHaveBeenCalledWith({
      contactId: 'c1',
      date: '2021-06-01',
    });
    await waitFor(() => expect(screen.getByText('Acme')).toBeTruthy());
    expect(screen.getByText(/Engineer/)).toBeTruthy();
  });

  it('shows the empty message when no employer was active on that date', async () => {
    employerAsOf.mockResolvedValue({ success: true, data: [] });

    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('2019-01-01');

    await waitFor(() =>
      expect(screen.getByText('No employer on this date')).toBeTruthy()
    );
  });

  it('surfaces a backend error', async () => {
    employerAsOf.mockResolvedValue({ success: false, error: 'boom' });

    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('2021-01-01');

    await waitFor(() => expect(screen.getByText('boom')).toBeTruthy());
  });

  it('clearing the date resets the result without calling the backend', () => {
    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('');
    expect(employerAsOf).not.toHaveBeenCalled();
  });
});
