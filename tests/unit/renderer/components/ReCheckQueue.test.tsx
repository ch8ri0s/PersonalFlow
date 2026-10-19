// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.3 — Re-check Queue: staleness is conveyed by TEXT + aria-label
 * (never color alone), rows are keyboard-operable buttons, and clicking a row
 * navigates to the contact profile (existing contact navigation; no LinkedIn
 * deep-link in v1).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';

const mockNavigate = vi.fn();
const mockSetSearchParams = vi.fn();
let searchParams = new URLSearchParams();
let whatToFixProps: {
  initialPage?: number;
  onPageChange?: (page: number) => void;
} = {};
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [searchParams, mockSetSearchParams],
}));

// Story 49.5: the What to Fix tab has its own suite (WhatToFixList.test.tsx).
vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/WhatToFixList',
  () => ({
    WhatToFixList: (props: {
      initialPage?: number;
      onPageChange?: (page: number) => void;
    }) => {
      whatToFixProps = props;
      return (
        <div
          data-testid="what-to-fix-stub"
          data-initial-page={props.initialPage}
        />
      );
    },
  })
);

// Slice 1-reconnect-ui: the Reconnect tab has its own suite
// (ReconnectSuggestionsList.test.tsx).
vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/ReconnectSuggestionsList',
  () => ({
    ReconnectSuggestionsList: () => <div data-testid="reconnect-stub" />,
  })
);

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
    searchParams = new URLSearchParams();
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

  describe('What to Fix tab (Story 49.5)', () => {
    it('opens on the verification queue by default', () => {
      render(<ReCheckQueue />);
      expect(screen.getByTestId('recheck-queue-list')).toBeInTheDocument();
      expect(screen.queryByTestId('what-to-fix-stub')).not.toBeInTheDocument();
      expect(
        screen.getByTestId('recheck-queue-tab-verification')
      ).toHaveAttribute('aria-selected', 'true');
    });

    it('deep-links to the What to Fix tab with ?tab=what-to-fix', () => {
      searchParams = new URLSearchParams('tab=what-to-fix');
      render(<ReCheckQueue />);
      expect(screen.getByTestId('what-to-fix-stub')).toBeInTheDocument();
      expect(
        screen.queryByTestId('recheck-queue-list')
      ).not.toBeInTheDocument();
    });

    /** Applies the last functional setSearchParams update to `prev`. */
    const lastUpdate = (prev: string) => {
      const [update, options] = mockSetSearchParams.mock.lastCall!;
      expect(options).toEqual({ replace: true });
      return String(update(new URLSearchParams(prev)));
    };

    it('records the selected tab in the URL and keeps the other params', async () => {
      render(<ReCheckQueue />);
      await userEvent
        .setup()
        .click(screen.getByTestId('recheck-queue-tab-what-to-fix'));
      expect(lastUpdate('page=2&q=x')).toBe('page=2&q=x&tab=what-to-fix');
    });

    it('drops only the tab param when going back to Verification', async () => {
      searchParams = new URLSearchParams('tab=what-to-fix&page=2');
      render(<ReCheckQueue />);
      await userEvent
        .setup()
        .click(screen.getByTestId('recheck-queue-tab-verification'));
      expect(lastUpdate('tab=what-to-fix&page=2')).toBe('page=2');
    });

    it('seeds the What to Fix page from ?page= and records page changes', () => {
      searchParams = new URLSearchParams('tab=what-to-fix&page=3');
      render(<ReCheckQueue />);
      expect(screen.getByTestId('what-to-fix-stub')).toHaveAttribute(
        'data-initial-page',
        '3'
      );
      act(() => whatToFixProps.onPageChange?.(4));
      expect(lastUpdate('tab=what-to-fix&page=3')).toBe(
        'tab=what-to-fix&page=4'
      );
    });

    it('falls back to page 1 on an invalid ?page=', () => {
      searchParams = new URLSearchParams('tab=what-to-fix&page=-2');
      render(<ReCheckQueue />);
      expect(screen.getByTestId('what-to-fix-stub')).toHaveAttribute(
        'data-initial-page',
        '1'
      );
    });
  });

  describe('Reconnect tab (slice 1-reconnect-ui)', () => {
    it('deep-links to the Reconnect tab with ?tab=reconnect', () => {
      searchParams = new URLSearchParams('tab=reconnect');
      render(<ReCheckQueue />);
      expect(screen.getByTestId('reconnect-stub')).toBeInTheDocument();
      expect(
        screen.queryByTestId('recheck-queue-list')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('recheck-queue-tab-reconnect')).toHaveAttribute(
        'aria-selected',
        'true'
      );
    });

    it('records the Reconnect tab in the URL and keeps the other params', async () => {
      render(<ReCheckQueue />);
      await userEvent
        .setup()
        .click(screen.getByTestId('recheck-queue-tab-reconnect'));
      const [update, options] = mockSetSearchParams.mock.lastCall!;
      expect(options).toEqual({ replace: true });
      expect(String(update(new URLSearchParams('q=x')))).toBe(
        'q=x&tab=reconnect'
      );
    });
  });
});
