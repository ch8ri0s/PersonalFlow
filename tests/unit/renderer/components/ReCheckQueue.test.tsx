// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.3 — Re-check Queue: staleness is conveyed by TEXT + aria-label
 * (never color alone), rows are keyboard-operable buttons, and clicking a row
 * navigates to the contact profile (existing contact navigation; no LinkedIn
 * deep-link in v1).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

const mockUseContacts = vi.fn();
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      const map: Record<string, string> = {
        'recheckQueue.title': 'Re-check Queue',
        'recheckQueue.description': 'Stalest first',
        'recheckQueue.empty': 'Nothing to re-check',
      };
      if (key === 'recheckQueue.openContact') {
        return `Open ${params?.name} to re-check`;
      }
      return map[key] || key;
    },
    tContacts: (key: string, params?: Record<string, unknown>) => {
      if (key === 'neverVerified') return 'Never verified';
      if (key === 'verifiedStaleOn') return `Last verified ${params?.date}`;
      return key;
    },
  }),
  useContacts: (...args: unknown[]) => mockUseContacts(...args),
}));

vi.mock('../../../../src/renderer/src/services/AnalyticsService', () => ({
  analyticsService: { trackPageView: vi.fn() },
}));

vi.mock('../../../../src/renderer/src/components/molecules/PageHeader', () => ({
  PageHeader: ({ title, description }: any) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/LoadingSpinner', () => ({
  LoadingSpinner: () => <div data-testid="loading-spinner" />,
}));

vi.mock('../../../../src/renderer/src/components/ErrorMessage', () => ({
  ErrorMessage: ({ message }: { message: string }) => (
    <div data-testid="error-message">{message}</div>
  ),
}));

import { ReCheckQueue } from '../../../../src/renderer/src/pages/ReCheckQueue';

describe('ReCheckQueue (Story 55.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseContacts.mockReturnValue({
      data: [
        {
          id: 'c-never',
          firstName: 'Zoe',
          lastName: 'Never',
          lastVerifiedAt: null,
        },
        {
          id: 'c-stale',
          firstName: 'Al',
          lastName: 'Old',
          lastVerifiedAt: '2020-01-01T00:00:00Z',
        },
      ],
      loading: false,
      error: null,
    });
  });

  it('requests the stalest-first sort via the verification_staleness order key', () => {
    render(<ReCheckQueue />);
    const [, , pagination] = mockUseContacts.mock.calls[0];
    expect(pagination.sort).toEqual([
      { field: 'verification_staleness', direction: 'asc' },
    ]);
  });

  it('filters to only stale/never-verified contacts (never the full list)', () => {
    render(<ReCheckQueue />);
    const [filters] = mockUseContacts.mock.calls[0];
    expect(filters).toEqual({ verification_stale: true });
  });

  it('renders the empty state when the filtered query returns no stale contacts', () => {
    mockUseContacts.mockReturnValue({ data: [], loading: false, error: null });
    render(<ReCheckQueue />);
    expect(screen.getByTestId('recheck-queue-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('recheck-queue-list')).not.toBeInTheDocument();
  });

  it('conveys staleness with TEXT and an aria-label (not color alone)', () => {
    render(<ReCheckQueue />);

    // Visible text for both states.
    expect(screen.getByText('Never verified')).toBeInTheDocument();
    expect(screen.getByText(/^Last verified /)).toBeInTheDocument();

    // Each row carries an accessible name.
    const neverRow = screen.getByTestId('recheck-queue-row-c-never');
    expect(neverRow).toHaveAttribute(
      'aria-label',
      'Open Zoe Never to re-check'
    );
  });

  it('navigates to the contact profile when a row is activated', () => {
    render(<ReCheckQueue />);
    fireEvent.click(screen.getByTestId('recheck-queue-row-c-never'));
    expect(mockNavigate).toHaveBeenCalledWith('/contacts/c-never');
  });

  it('renders a semantic list with an empty message when nothing is stale', () => {
    mockUseContacts.mockReturnValue({ data: [], loading: false, error: null });
    render(<ReCheckQueue />);
    expect(screen.getByTestId('recheck-queue-empty')).toBeInTheDocument();
  });
});
