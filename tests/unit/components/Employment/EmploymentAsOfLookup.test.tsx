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
  it('renders an accessible, labelled DATE input', () => {
    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    const input = screen.getByLabelText('Employer as of date');
    // Content assertions, not existence: the label must resolve to the actual
    // date input the lookup is driven by.
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('data-testid', 'employment-asof-input');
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
    // The result item renders "<company> — <title>" (the component's full
    // employment line; it intentionally renders no dates — a full time-scrubber
    // with date ranges is out of the story's scope).
    await waitFor(() =>
      expect(screen.getByTestId('employment-asof-item')).toHaveTextContent(
        'Acme — Engineer'
      )
    );
  });

  it('shows the empty message when no employer was active on that date', async () => {
    employerAsOf.mockResolvedValue({ success: true, data: [] });

    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('2019-01-01');

    await waitFor(() =>
      expect(screen.getByTestId('employment-asof-result')).toHaveTextContent(
        'No employer on this date'
      )
    );
    // Empty state renders no employment items.
    expect(screen.queryByTestId('employment-asof-item')).toBeNull();
  });

  it('surfaces a backend error', async () => {
    employerAsOf.mockResolvedValue({ success: false, error: 'boom' });

    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('2021-01-01');

    await waitFor(() =>
      expect(screen.getByTestId('employment-asof-result')).toHaveTextContent(
        'boom'
      )
    );
    expect(screen.queryByTestId('employment-asof-item')).toBeNull();
  });

  it('clearing the date resets the result without calling the backend', () => {
    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('');
    expect(employerAsOf).not.toHaveBeenCalled();
  });

  it('a stale (slower) earlier lookup cannot overwrite the newer date result', async () => {
    // Pins the useEmployerAsOf sequence-token guard (review P2): two lookups
    // race, the FIRST resolves LAST — its stale payload must be dropped, and
    // the rendered employer must belong to the SECOND (newest) date.
    let resolveFirst!: (v: unknown) => void;
    let resolveSecond!: (v: unknown) => void;
    employerAsOf
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveFirst = resolve))
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveSecond = resolve))
      );

    render(<EmploymentAsOfLookup contactId="c1" t={mockT} />);
    setDate('2018-06-01'); // lookup #1 (will be superseded)
    setDate('2023-06-01'); // lookup #2 (the date the user actually wants)
    expect(employerAsOf).toHaveBeenCalledTimes(2);

    // Newest request resolves first…
    resolveSecond({
      success: true,
      data: [
        {
          relationId: 'r2',
          companyId: 'globex',
          companyName: 'Globex',
          jobTitle: 'Lead',
          startDate: '2022-01-01',
          endDate: null,
          isCurrent: true,
        },
      ],
    });
    await waitFor(() =>
      expect(screen.getByTestId('employment-asof-item')).toHaveTextContent(
        'Globex — Lead'
      )
    );

    // …then the stale first request finally lands with a DIFFERENT employer.
    resolveFirst({
      success: true,
      data: [
        {
          relationId: 'r1',
          companyId: 'acme',
          companyName: 'Acme',
          jobTitle: 'Engineer',
          startDate: '2015-01-01',
          endDate: '2019-12-31',
          isCurrent: false,
        },
      ],
    });
    // Deterministically flush the stale request's continuation (the hook's
    // `.then` was attached before ours, so awaiting the same promise
    // guarantees the guard code has run) before asserting nothing changed.
    await employerAsOf.mock.results[0].value;
    // The stale payload must be dropped: still Globex, never Acme.
    expect(screen.getByTestId('employment-asof-item')).toHaveTextContent(
      'Globex — Lead'
    );
    expect(screen.queryByText(/Acme/)).toBeNull();
  });
});
