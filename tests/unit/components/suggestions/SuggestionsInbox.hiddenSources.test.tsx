// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.3 (AD-31, FR-L29, UX-DR56): with the hidden-sources list active the
 * Suggestions view starts no Gmail scan (on open, Refresh or Try again),
 * offers no "Scan for tags" while the tag workflow's sources are all hidden,
 * never shows the Gmail consent row, and its pending tab says proposals come
 * from a connected assistant. Stored suggestions keep their provenance line.
 *
 * `SuggestionsInbox.test.tsx` pins today's behaviour with the list inactive;
 * the last block here checks the gates flip back with `[]`.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SuggestionsInbox } from '../../../../src/renderer/src/components/suggestions/SuggestionsInbox';
import type { Suggestion } from '../../../../src/renderer/src/hooks/ai/useSuggestions';
import { HIDDEN_SOURCES } from '../../../../src/shared/hiddenSources';

const HIDDEN_LIST = [...HIDDEN_SOURCES];

const mockFetchSuggestions = vi.fn();
const mockRefresh = vi.fn();

const { mockGmailRefresh, mockScanProgress, mockRunTagExtraction } = vi.hoisted(
  () => ({
    mockGmailRefresh: vi.fn(),
    mockScanProgress: vi.fn(),
    mockRunTagExtraction: vi.fn(),
  })
);

vi.mock('../../../../src/renderer/src/hooks/ai/useSuggestions', () => ({
  useSuggestions: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/ipc/clients', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  gmailClient: { refresh: mockGmailRefresh },
  gmailScanClient: { progress: mockScanProgress },
  workflowContactClient: { runEmailTagExtraction: mockRunTagExtraction },
}));
vi.mock(
  '../../../../src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta',
  () => ({
    GmailScanConsentCta: () => (
      <button type="button" data-testid="gmail-scan-manage-consent">
        Manage consent
      </button>
    ),
  })
);

import { useSuggestions } from '../../../../src/renderer/src/hooks/ai/useSuggestions';
import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
} from '../../../../src/renderer/src/hooks/app/useHiddenSources';

const mockUseSuggestions = useSuggestions as ReturnType<typeof vi.fn>;

const emptyCounts = {
  pending: 0,
  approved: 0,
  dismissed: 0,
  deferred: 0,
  total: 0,
};

function setupMockWith(
  suggestions: Suggestion[],
  overrides: { error?: string | null; counts?: typeof emptyCounts } = {}
) {
  mockUseSuggestions.mockReturnValue({
    suggestions,
    counts: overrides.counts ?? emptyCounts,
    isLoading: false,
    error: overrides.error ?? null,
    fetchSuggestions: mockFetchSuggestions,
    approveSuggestion: vi.fn(),
    dismissSuggestion: vi.fn(),
    deferSuggestion: vi.fn(),
    bulkApprove: vi.fn(),
    bulkDismiss: vi.fn(),
    refresh: mockRefresh,
  });
}

function storeFilters(filters: Record<string, string>) {
  localStorage.setItem(
    'personalflow:suggestions:filters',
    JSON.stringify(filters)
  );
}

const PENDING_ASSISTANT_TITLE = 'Nothing to review yet';
const PENDING_ASSISTANT_DESCRIPTION =
  'Proposals from a connected assistant appear here.';

describe('SuggestionsInbox — hidden sources (Story 89.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setupMockWith([]);
    setHiddenSourcesForTests(HIDDEN_LIST);
    mockGmailRefresh.mockResolvedValue({
      success: false,
      error: 'Consent for Gmail is missing or has been withdrawn',
      code: 'CONSENT_REQUIRED',
    });
    mockScanProgress.mockResolvedValue({
      success: true,
      data: { status: 'error', error_code: 'CONSENT_REQUIRED' },
    });
    mockRunTagExtraction.mockResolvedValue({
      success: true,
      data: { total: { suggestionsCreated: 0 } },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    resetHiddenSourcesForTests();
  });

  it('fetches the list on opening an empty view but starts no Gmail scan or progress poll', async () => {
    vi.useFakeTimers();
    render(<SuggestionsInbox />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(mockFetchSuggestions).toHaveBeenCalled();
    expect(mockGmailRefresh).not.toHaveBeenCalled();
    expect(mockScanProgress).not.toHaveBeenCalled();
  });

  it('re-queries the suggestions on Refresh without a Gmail scan', async () => {
    render(<SuggestionsInbox />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /refresh/i }));
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockGmailRefresh).not.toHaveBeenCalled();
  });

  it("re-queries the suggestions on the error banner's Try again without a Gmail scan", async () => {
    setupMockWith([], { error: 'Failed to load suggestions' });
    render(<SuggestionsInbox />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockGmailRefresh).not.toHaveBeenCalled();
  });

  it('offers no "Scan for tags" while Gmail and calendar are hidden', () => {
    render(<SuggestionsInbox />);

    expect(
      screen.queryByRole('button', { name: /scan for tags/i })
    ).not.toBeInTheDocument();
    expect(mockRunTagExtraction).not.toHaveBeenCalled();
  });

  it('offers "Scan for tags" while one tag source is still visible (only gmail hidden)', async () => {
    setHiddenSourcesForTests(['gmail']);
    render(<SuggestionsInbox />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /scan for tags/i }));
    });
    expect(mockRunTagExtraction).toHaveBeenCalledTimes(1);
    expect(mockGmailRefresh).not.toHaveBeenCalled();
  });

  it('never renders the consent banner or its Manage consent row', async () => {
    vi.useFakeTimers();
    render(<SuggestionsInbox />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /refresh/i }));
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(
      screen.queryByTestId('suggestions-scan-consent-banner')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('gmail-scan-manage-consent')
    ).not.toBeInTheDocument();
  });

  it('shows the assistant empty state on the pending tab, with a muted icon and no source offer', () => {
    const { container } = render(<SuggestionsInbox />);

    expect(screen.getByText(PENDING_ASSISTANT_TITLE)).toBeInTheDocument();
    expect(screen.getByText(PENDING_ASSISTANT_DESCRIPTION)).toBeInTheDocument();
    expect(
      screen.queryByText('No pending suggestions')
    ).not.toBeInTheDocument();
    const icon = container.querySelector('svg.h-12');
    expect(icon).toHaveClass('text-muted-foreground');
    // No connect offer and no hidden source named anywhere in the view.
    expect(
      screen.queryByRole('button', { name: /connect/i })
    ).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      /gmail|linkedin|calendar|outlook/i
    );
  });

  it.each([
    ['deferred', 'No snoozed suggestions'],
    ['approved', 'No approved suggestions'],
    ['dismissed', 'No dismissed suggestions'],
  ])('keeps the %s tab empty state', (statusFilter, title) => {
    storeFilters({ statusFilter });
    render(<SuggestionsInbox />);

    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.queryByText(PENDING_ASSISTANT_TITLE)).not.toBeInTheDocument();
  });

  it('keeps the From assistants empty state on the pending tab', () => {
    storeFilters({ sourceFilter: 'agents' });
    render(<SuggestionsInbox />);

    expect(
      screen.getByText('No suggestions from assistants')
    ).toBeInTheDocument();
    expect(screen.queryByText(PENDING_ASSISTANT_TITLE)).not.toBeInTheDocument();
  });

  it('lists assistant proposals and other stored suggestions with their provenance line unchanged', () => {
    const agentProposal: Suggestion = {
      id: 'agent-1',
      suggestionType: 'contact',
      payload: {
        first_name: 'Grace',
        last_name: 'Hopper',
        provenance: { origin: 'user_request' },
      },
      confidence: 0.9,
      status: 'pending',
      sourceContext: 'agent:claude-code',
      createdAt: '2026-12-01T08:00:00Z',
      updatedAt: '2026-12-01T08:00:00Z',
    };
    const storedScan: Suggestion = {
      id: 'stored-1',
      suggestionType: 'contact',
      payload: { first_name: 'Ada', last_name: 'Lovelace' },
      confidence: 0.8,
      status: 'pending',
      sourceContext: 'vcard_import',
      createdAt: '2026-12-01T09:00:00Z',
      updatedAt: '2026-12-01T09:00:00Z',
    };
    // Data is kept (DW-1020): an old Gmail-scan suggestion stays listed with
    // its raw provenance line; nothing filters or relabels it.
    const oldGmailScan: Suggestion = {
      id: 'stored-gmail-1',
      suggestionType: 'contact',
      payload: { first_name: 'Alan', last_name: 'Turing' },
      confidence: 0.7,
      status: 'pending',
      sourceContext: 'gmail_scan',
      createdAt: '2026-11-01T09:00:00Z',
      updatedAt: '2026-11-01T09:00:00Z',
    };
    setupMockWith([agentProposal, storedScan, oldGmailScan], {
      counts: { ...emptyCounts, pending: 3, total: 3 },
    });
    render(<SuggestionsInbox />);

    expect(screen.getByText(/Grace Hopper/)).toBeInTheDocument();
    expect(
      screen.getByText('via Claude Code, from user request')
    ).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText('Source: vcard_import')).toBeInTheDocument();
    expect(screen.getByText(/Alan Turing/)).toBeInTheDocument();
    expect(screen.getByText('Source: gmail_scan')).toBeInTheDocument();
  });

  describe('list inactive ([]) — gates flip back to today', () => {
    beforeEach(() => {
      setHiddenSourcesForTests([]);
    });

    it('auto-scans an empty view and offers the tag scan and today’s copy', async () => {
      render(<SuggestionsInbox />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockGmailRefresh).toHaveBeenCalledWith({ force: true });
      expect(
        screen.getByRole('button', { name: /scan for tags/i })
      ).toBeInTheDocument();
      expect(screen.getByText('No pending suggestions')).toBeInTheDocument();
      expect(
        screen.queryByText(PENDING_ASSISTANT_TITLE)
      ).not.toBeInTheDocument();
    });

    it('shows the consent banner when the scan is refused for consent', async () => {
      render(<SuggestionsInbox />);

      expect(
        await screen.findByTestId('suggestions-scan-consent-banner')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('gmail-scan-manage-consent')
      ).toBeInTheDocument();
    });
  });
});
